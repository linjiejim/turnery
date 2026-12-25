<p><img src="resources/icon-64.png" width="64" alt="Turnery"></p>

# Turnery

English · [简体中文](README.zh-CN.md)

Your local coding agent (Claude Code, Codex…) builds parametric parts through MCP or the command line. In the Turnery window you watch each step as it is built, drag parameters, change features and leave notes on faces or edges; the agent sees them on its next call.

The name: a turnery is a turning shop, where stock is held on a spindle and cut into shape pass by pass; a turn is also one round of an agent. The logo is a lowercase t extruded to a thickness, its top cut at an angle: a sketch extruded into a solid. The logo and icons are made by `resources/logo/make-logo.py` (exact geometry from build123d) and `scripts/make-icons.py`.

- The modeling is the same as in the Turnery workbench on the website: feature tree JSON, semantic selectors, the OpenCascade kernel (`app/src/studio`).
- The AI is either your own agent (then Turnery calls no model and needs no key) or the built-in assistant: the Chat icon in the right panel, with a model and key you set up (`~/.turnery/providers.json`, or the environment variable `TURNERY_API_KEY_<PRESET>`). From the command line: `turnery model`, `turnery ask "<one sentence>"`. The assistant can only call modeling commands. It and outside agents are each told separately what changed since their last call.
- You don't need a project to start: the start page has the same chat. Say what you want to make, or talk an idea through first; nothing is written until the agent begins. Then it names and makes the project itself, the window switches to it, and the conversation goes on in the right panel and is listed with that project. Under the input you pick where the project goes: a temporary project unless you say, this computer, a shared space, or a folder. If the name is taken, the new project gets a number.
- A temporary project is in `~/.turnery/projects/` like the others, only marked and listed apart on the start page. Nothing deletes it by itself: “Temporary” (临时) beside its name, or its card's ⋯ menu, keeps it, moves it to a folder or a shared space (its history and conversations go along), or puts it in the Trash.
- The chat window can also be handed to Codex or OpenCode on your computer: click the model name under the chat and choose one under “Who answers”. Codex is your own `codex` (0.171.0 or newer) on the ChatGPT subscription you signed in to with `codex login`. OpenCode is your own `opencode` (1.16 or newer): it has free models of its own, and `opencode auth login` adds your providers. Turnery never signs you in and never touches their credentials. The agent works in the project folder (on the start page, in an empty folder of the conversation's own under `~/.turnery/chats/work/`); modeling commands run directly, and it asks you in the chat first before it edits files or runs commands (Codex also before other tools; OpenCode also before fetching pages). Its model, reasoning and mode are picked under the chat. Settings are in `~/.turnery/agents.json`. The protocol is ACP: the codex-acp adapter ships in `dist/agents/`; OpenCode speaks it itself (`opencode acp`).
- Pictures go with a message (a photo, a sketch, a screenshot): drag them onto the chat, paste them, or use the picture button; up to 6, larger ones brought down to 1600 px. The built-in assistant gets them when its model can see images (the switch in its model settings); Codex and OpenCode get them as they are.
- You can keep talking while it works. Codex and OpenCode take what you add into the running turn (ACP's `_session/steering`, or a second prompt for OpenCode 1.x); the built-in assistant gets it with the result of its next modeling command, the way it hears of new notes. What can't go in is sent as the next message when the turn ends; after Stop, it goes back into the input instead.
- A part is one `.turnery.json` file (feature tree JSON). It goes in git and you can edit it directly. Notes are in the `.notes.json` next to it.
- A folder is a project. The left panel and Move to show folders containing parts or assemblies, including their ancestors. Empty folders created in Turnery stay visible until you close the project so you can move files into them. Hiding folders leaves their contents on disk. Each level lists assemblies, folders and parts in that order. A folder shows how many model files it holds, subfolders included; a file shows only that it can’t be read or has open notes. Top-level `archive/` and `归档/` start folded, with `archive/` last among folders. Fold states are saved locally per project. Drag a file or folder onto a folder to move it there (⌘ or ⇧ click selects several); what refers to it (`uses`, component and import paths, in assemblies and parts) is rewritten for the new places, and the notes go with the file. The ⋯ on a row has New folder, Rename, Part info… (part number, material, supplier, category, tags, description: the BOM lists them, and changing them rebuilds nothing), Move to…, Archive (a move into `archive/`) and Show in Finder. A scan reads 8 levels and 2000 files; past a few hundred rows the list draws only what is in view. “File → New project” (文件 → 新建项目) makes a folder with an empty assembly and a shared parameter file of the same name, a `turnery-project.json` and a `.gitignore` (ignoring `exports/` and `.turnery/`). “+ Part” (+ 零件) at the bottom of an assembly's feature tree makes a new part (under `parts/`, using the project's parameters) or adds an existing part or a STEP file.
- New projects go under `~/.turnery/projects/` by default and are named by the time (`YYYYMMDDhhmmss`) unless you rename them. An optional `turnery-project.json` at the top of the project folder (fields name, description, entry, cover) says where the project root is (the nearest one up from a part, never past the home folder), the project name the left panel shows, and which file opens first (entry); without it the root is guessed as before, and opening a project opens the assembly named after the folder, if there is one. The recommended layout: split a big project into folders by function, each holding its own subassembly and parts; `lib/` for parts copied from the component library, `refs/` for bought-in STEP files, `exports/` for exports, `archive/` for archived files.
- One project per window. Several projects can be open at once without getting in each other's way: each window has its own engine and kernel thread. When the current window already has a project, “New project” (新建项目) and “Open project” (打开项目) open a new window; a project is only ever open in one window. “File → New window” (文件 → 新建窗口, ⌥⌘N) opens an empty window.
- Hover over or focus a right panel icon to see its name. The gear at the right end of the status bar opens Settings. Choose an appearance, accent color and language there. Appearance and language follow the system by default.
- The home button in the title bar (⇧⌘H) closes the window's project and goes back to the start page. On the start page you pick on the left where to look: what you opened lately, this computer (projects you opened, plus those in `~/.turnery/projects/`) or a shared space. The projects there are listed on the right by picture, and you can search by name. Names, descriptions and pictures come from each project's `turnery-project.json`; without a picture named there, `cover.png` or `cover.jpg` at the project's root is used. A card's ⋯ menu takes a project of this computer off the list (its folder stays, and opening it brings it back), or renames a space's project folder or removes it from the space. A new empty project, templates and connecting an agent are under ⋯ at the top right. With no project yet, the start page shows the chat input, templates and the example that ships with the app (a sensor enclosure). Opening the example copies it to `~/.turnery/projects/sensor-enclosure/`, and your changes stay in that copy. Turnery always starts on the start page, unless you open a file with it.
- Explanations in the interface are tucked into a gray ⓘ: point at it to show all of it, move away to hide it. A click keeps it open until you click elsewhere or press Esc.
- ⌘= / ⌘- / ⌘0 zoom the whole window, and the zoom is kept for the next launch. In an assembly, select parts and press H to hide them; ⇧H shows every hidden part (the toolbar of the selected part has both as buttons too).

## Install and run

```bash
cd app && npm install --registry=https://registry.npmmirror.com      # the shared code and dependencies
cd ../desktop
ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/ NODE_USE_ENV_PROXY=1 \
  npm install --registry=https://registry.npmmirror.com
npm run build      # builds into dist/
npm start          # opens Turnery
```

- The Electron binary is downloaded from GitHub; the mirrors above are for when a direct connection is slow. `NODE_USE_ENV_PROXY=1` makes Node's fetch use `https_proxy`.
- `npm run dev`: the window is served by the Vite dev server (hot reload). After changing the main process or the engine, run it again.
- `npm run dist`: packages `release/mac-arm64/Turnery.app`, then `scripts/release.mjs` signs and notarizes it with the Developer ID certificate and makes the dmg and the update zip in `release/upload/` (see Releasing). Without the signing credentials (below) it stops and says what is missing; `npm run dist -- --allow-adhoc` makes an unsigned test build instead. A local build writes no update manifest and is never pushed to installed apps.

## Download, install and update

Download `Turnery-<version>-arm64.dmg` from [GitHub Releases](https://github.com/linjiejim/turnery/releases/latest) (`x64` for an Intel Mac) and drag Turnery to Applications. Since 0.15.0 Turnery is signed and notarized, so macOS opens it after its usual “downloaded from the internet” prompt.

Once installed, Turnery updates itself: it checks 15 seconds after launch and then every 6 hours. When the download is ready, the title bar shows “Restart to update to x.y.z” (重启以更新到 x.y.z). You don't have to click it: the new version goes in the next time you quit Turnery. The installing takes a few seconds after Turnery has quit, up to half a minute on a busy computer; opened again meanwhile, Turnery says so, steps aside and opens by itself when it is done (`desktop/src/update/installing.ts`). How it downloads depends on the copy's code signature (read at the first check):

- A copy signed by a team uses Electron's own updater (Squirrel.Mac). It reads `turnery-feed-darwin-<arch>.json` from the latest release; when the feed offers a delta from the running version it downloads only that (the changes, usually a few MB), and otherwise, or when anything about the delta fails, the full zip. An interrupted download resumes at the next check. It installs the new app only if its code signature satisfies the running one's; such a copy never falls back to the second way.
- Any other copy (ad hoc, like the 0.14.x builds) reads `turnery-update.json`, downloads the zip for this machine, verifies its size, SHA-256 and signature (the public key is built into the app, `desktop/src/update/public-key.ts`), and unpacks it into a hidden folder `.turnery-update/` next to the app.

- Menu Turnery → “Check for updates…” (检查更新…): checks now and tells you the result (up to date, downloading, or why it failed).
- The first launch after an update says “Updated to x.y.z · See what’s new” (已更新到 x.y.z · 查看更新内容) for a few seconds; “See what’s new” lists what changed in every version since the one you had. Menu Turnery → “What’s new…” (查看更新内容…) shows all of it. The notes are built into the app (`desktop/CHANGELOG.md`, in the window's language); a first install says nothing.
- Menu Turnery → “Check for updates automatically” (自动检查更新): untick it to stop the automatic checks. The setting is stored in `~/.turnery/settings.json`.
- Only a Turnery.app in a writable location can update itself: not when it runs straight from the dmg, and not when macOS runs it in isolation (App Translocation). Checking for updates tells you why.
- Downloads follow the system proxy (Chromium's network stack for the manifest and the feed, macOS's for Squirrel's downloads). Squirrel doesn't report its progress: the percentage comes from the size of the temporary file it downloads into (`CFNetworkDownload_*.tmp` in `$TMPDIR`) against the size the feed names. When another app downloads the same way at the same time and the files can't be told apart, no percentage is shown.
- For testing, the environment variable `TURNERY_UPDATE_URL` points to another manifest and `TURNERY_FEED_URL` to another feed; signatures are still verified.

### Forced updates

For a security hole or a bug that damages files (not for new features), a release can require every older copy to update before it is used again. [`update-policy.json`](update-policy.json) says from which version:

```json
{ "minimum": "1.4.0", "why": { "zh": "1.3.x 保存装配时可能把共用参数写坏。", "en": "1.3.x can damage shared parameters when it saves an assembly." } }
```

- `minimum` `0.0.0` requires nothing. Any other value must be at or below the version being released (`release.mjs` stops otherwise, and `npm test` checks the committed file against `package.json`), and `why` needs both languages: the window shows it.
- `release.mjs` signs the minimum with the update key, over a statement of its own (`turnery-minimum`, the version), and puts `minimum` (version, signature, `why`) at the top level of `turnery-update.json` and of every `turnery-feed-darwin-*.json`. Squirrel reads only `currentRelease` and `releases` and passes it by. Without the key the minimum is left out, with a warning. `why` isn't signed, like the notes.
- Every check, automatic or from the menu, reads the minimum from the feed or manifest it fetches anyway (`requiredMinimum` in `src/update/manifest.ts`). A minimum that is malformed or not signed with Turnery's key is ignored, with a warning in the log; one at or below the running version asks nothing.
- When the running version is below it, the download starts as usual and the window is covered by “Turnery needs an update” (Turnery 需要更新), which can't be closed: why, the download's progress, then “Restart to update” (重启以更新). A failed download says why and offers “Download again” (重新下载); “Download from the web” (从网页下载) opens the latest release. A copy that can't replace itself (run from the dmg, App Translocation) shows the reason.
- Meanwhile the agents' tools stop: every call that goes through the app (over MCP or the command line) and the built-in assistant's fails with a message saying that this version is stopped, why, and how to update (`stoppedForUpdate` in `src/main/main.ts`). `turnery … --no-app`, and the command line when the app can't start, run an engine of their own and aren't stopped.
- This holds until Turnery restarts on the new version, or until a later feed asks less (a lower minimum, or none, lifts it at the next check). It isn't remembered between launches: started again on the old version, Turnery is stopped again at its first check, 15 seconds after launch.
- With “Check for updates automatically” off nothing checks on its own, so nothing is required until the person checks by hand. Unpackaged runs (`npm start`) never check.
- Leave the minimum in place in later releases: a copy that skipped the fixed version still needs it. Raise it again only for the next such fix.

### Releasing

What changed is written once, in [`CHANGELOG.md`](CHANGELOG.md) and its Chinese twin [`CHANGELOG.zh-CN.md`](CHANGELOG.zh-CN.md): one section per version, the groups Heads-up / New / Improved / Fixed (注意 / 新增 / 改进 / 修复), the rules in jim-uiux's `references/patterns/updates.md`. The release page, the `notes` in `turnery-update.json` and the app's “What’s new” all come from there.

1. Draft the next section from the commits since the last tag (`feat`, `fix`, `perf` and breaking changes go in; the version is worked out from them, or give `--version x.y.z`):
   ```bash
   cd desktop
   node scripts/release-notes.mjs draft --write --tag-prefix turnery-v
   node scripts/release-notes.mjs draft --write --tag-prefix turnery-v --file CHANGELOG.zh-CN.md
   ```
2. Edit both drafts into plain words for the people using the app: one thing per line, in the right group, nothing they wouldn't notice; no commit or PR numbers, module names or refactors. Changes only the website sees start with “Website:” (网站：) or go. The two files keep the same versions, groups and number of items (`app/src/tests/unit/release-notes.test.ts`).
3. Change `version` in `desktop/package.json` (and the version at the top of `package-lock.json`) to the one drafted, commit it with the notes as `chore(turnery): <version>`, and merge into main. CI fails when the version in `package.json` has no section in either file. When this version fixes a security hole or a bug that damages files, raise `minimum` in `update-policy.json` to it in the same commit, with `why` in both languages (see “Forced updates”).
4. Push the tag `turnery-v<version>`. The workflow `.github/workflows/turnery-release.yml` checks that the last full end-to-end run on main passed (`e2e-full.yml`, nightly; run it by hand if it failed) and that the tag matches the version, builds the arm64 and x64 packages on macOS, signs and notarizes them (see below), creates a draft release and uploads the dmgs, the zips, the deltas, the feeds and `turnery-update.json`. The draft's notes are the version's section, English then Chinese, then the download line; `turnery-update.json` carries the same notes (the signatures don't cover them). A version without a section is drafted from the commits, with a warning on the run: fix it before publishing. A release that already exists keeps its notes.
5. Check the draft, then publish it and mark it latest: `gh release edit turnery-v<version> --draft=false --latest`. Installed apps read only the latest published release, so the update goes out at this step. The latest release of this repository is reserved for Turnery.

Signing happens in CI, in a job of its own (the `sign` job) that is the only place the signing keys reach. They are secrets of the repository's `release` environment, which only `turnery-v*` and `turnery-dryrun-*` tags may use, and a tag ruleset keeps those tags to admins:

| In the `release` environment | What |
| --- | --- |
| secret `DEVELOPER_ID_P12` | the Developer ID Application certificate with its private key, as a `.p12`, base64-encoded |
| secret `DEVELOPER_ID_P12_PASSWORD` | the `.p12`'s password |
| secret `APPLE_API_KEY` | the App Store Connect API key (`.p8`, its text) that notarizes |
| secret `APPLE_API_ISSUER` | that key's issuer ID |
| secret `TURNERY_UPDATE_KEY` | the update key (below) |
| variable `DEVELOPER_ID_APPLICATION`, `APPLE_TEAM_ID`, `APPLE_API_KEY_ID` | the certificate's name, its team and the key's ID (not secret: every signed copy shows the first two) |

The `build` job installs the npm dependencies (and runs their install scripts) and packages the two bundles with no secrets at all; the `sign` job takes only those bundles, as data, and runs nothing from npm but `@electron/osx-sign` from the lockfile, installed with install scripts off. It imports the certificate into a temporary keychain, writes the API key to a file only its user can read, and deletes both when it ends, whatever happened. `scripts/macos-sign.mjs` signs every Mach-O in the App on its own under the hardened runtime (`resources/entitlements.mac.plist` for the app and its plain helpers, osx-sign's own for the GPU, renderer and plugin helpers), picking the certificate by its team; the dmg is then signed, notarized once (Apple's ticket covers the App inside), stapled, and judged by Gatekeeper together with the App. The App itself isn't stapled, so the copy in the dmg, in the zip and on users' Macs is the same byte for byte, and the next release's delta starts from exactly that. The deltas start from the previous published release's zips, downloaded in the job.

A dry run, to check the keys or the signing after a change: push a tag `turnery-dryrun-<anything>`. It builds, signs, notarizes and makes the deltas for the tree's version, publishes nothing and lists what it made. Delete the tag afterwards.

Without the signing keys the workflow still builds, but ad hoc, with a `::warning::` on the run page: other Macs refuse such a package at Gatekeeper, and it gets no feeds. The maintainer can still sign the draft locally and replace its files, then publish.

The feeds and the deltas in them are made only where the bundles that ship carry a team signature: in CI with the keys, or locally with `--keep-signature` for bundles signed elsewhere. An ad hoc build (the warning case in CI, or a local `--allow-adhoc`) gets no `turnery-feed-darwin-*.json`: a team-signed copy refuses an ad hoc zip, and a feed for one would only make it download and refuse it at every check (without a feed it reports “up to date”).

```bash
node scripts/release.mjs --keep-signature --key ~/.arbor-release/update-key.pem --notes notes.md --delta-from <dir>
```

`--keep-signature` keeps the bundles' team signature and does not re-sign or notarize them, and stops if one has no team signature; the bundles must already be notarized and stapled. It re-signs `turnery-update.json` for the new zips, which is why it needs the key. `--delta-from <dir>` (CI passes it on its own) takes the previous release's `mac-arm64/Turnery.app` and `mac/Turnery.app`, exactly as they shipped: per architecture it checks that both are intact and that the new one satisfies the old one's designated requirement (what installed copies check), makes a delta with Sparkle's `BinaryDelta` (pinned in `scripts/binary-delta.mjs`), applies it once to check it gives back the new bundle file for file, and offers it in the feed unless it is over half the zip. A new bundle that fails the old one's requirement stops the release (installed copies would refuse the zip as well); a delta that can't be made or doesn't check out is only left out, with the reason printed. Only the previous version gets a delta; older copies download the zip.

Ad hoc is never the default. For a local test build, `npm run dist -- --allow-adhoc` (or `node scripts/release.mjs --allow-adhoc`) prints a prominent warning and makes an unsigned, unnotarized package: other Macs refuse it at Gatekeeper and no feed is written. Without the flag, a run missing any credential stops before it clears `release/upload/`, lists the variables to set, and explains both ways forward.

Give only Mach-O files a signature of their own. A data file signed on its own (`.pak`, `.nib`, `.dat`; `@electron/osx-sign` does this by default) carries its signature in extended attributes, and `BinaryDelta` refuses to diff those (“Diffing code signed extended attributes are not supported”); the framework's `CodeResources` seals such files anyway.

Correct the notes in the changelog before tagging, not in the draft: the app shows what it was built with. A published section doesn't change afterwards; say what was wrong in the next version's notes.

The repository was called `featuretree` (until 2026-11-08) and then `arbor` (until 2026-11-10), and the app was once called Arbor. The rename changed the bundle id (`com.linjiejim.arbor` → `com.linjiejim.turnery`), so Arbor 0.5.x and earlier do not update to Turnery on their own: download it once by hand. Don't create a repository named `featuretree` or `arbor` again, or GitHub's redirects from the old addresses break. Old files still work: `*.arbor.json` and `*.arbor-asm.json` still open and save, and new files are `*.turnery.json`. On Turnery's first launch, `~/.arbor` is renamed to `~/.turnery` as a whole (left alone while the old Arbor is still running).

Update packages are signed with an ed25519 private key, stored in the `release` environment's secret `TURNERY_UPDATE_KEY` (PEM). The maintainer keeps a local backup in `~/.arbor-release/update-key.pem`. Installed apps accept only updates signed with this key: changing the key means replacing `public-key.ts` too, and everyone has to download the app again by hand. Before writing the manifest, `release.mjs` verifies the signature with the built-in public key, so a wrong key fails at release time and not on users' machines.

## Connect an agent

“Connect an agent” (接入 Agent) at the top right of the window gives the full commands for this machine. They look like this:

```bash
claude mcp add --scope user turnery -- /Applications/Turnery.app/Contents/Resources/bin/turnery mcp
```

```bash
codex mcp add turnery -- /Applications/Turnery.app/Contents/Resources/bin/turnery mcp
```

Claude Code can also install the plugin, which brings a `build-part` skill along with the MCP server:

```
/plugin marketplace add linjiejim/turnery
/plugin install turnery@turnery
```

The plugin is in the repository's `plugin/`. `plugin/scripts/turnery-mcp.sh` finds the installed Turnery (`/Applications`, `~/Applications` or the environment variable `TURNERY_BIN`); when it can't, it says on stderr where to get it. `packages/turnery-mcp/` is an npm launcher that does the same, for the MCP Registry and for clients that only take `npx`.

When running from source, use `desktop/bin/turnery` as the path. Other MCP agents take it in their `mcpServers` config (`command` + `args: ["mcp"]`).

Agents that work through skills and a shell instead of MCP use the command line, which has the same tools (see [Command line](#command-line)). Put it on PATH once:

```bash
/Applications/Turnery.app/Contents/Resources/bin/turnery setup --link
```

It links `turnery` into `/usr/local/bin` when you can write there, else `~/.local/bin` (and says so if that folder isn't on PATH); `--link <dir>` picks the folder. It replaces only an older link, never a file.

Then tell the agent, for example: “Use turnery to build an 80×50×30 box, 2 mm walls, R4 outer fillets, M3 tapped holes in the four corners. Check the dimensions and take a look when you are done.”

### Outside agents in the chat window

With Codex, the model menu shows the last saved choices while Turnery refreshes them in the background at startup. It asks the local `codex app-server` for `model/list` without starting a conversation or sending a prompt. After upgrading Codex, click “Check again” in model settings to refresh the list. A failed refresh leaves the saved choices in place. An existing session uses its own options.

The chat window can hand a conversation to an agent the person installed and signed in to themselves. Turnery starts that agent's ACP adapter (or the agent's own ACP mode) and gives it Turnery's MCP server. It never signs anyone in, and never reads, stores or forwards an agent's credentials: the agent keeps them itself, as it does in a terminal.

The agent gets the network settings a terminal would give it. An app opened from the Finder has none of the terminal's proxy variables, so Turnery reads them (`https_proxy` and the like) from the person's login shell, as it does `PATH`; with none there, it passes on the system proxy, with the system's list of addresses that bypass it, each time the agent starts. Without a proxy variable, Codex still sends its requests through the system proxy but opens its WebSocket to the service directly, and where that is blocked every new conversation waits about two minutes before Codex falls back to HTTPS. What the agent reports that isn't its answer (a warning, a compacted context) comes as an ACP notice and shows as a gray line in the answer, marked when it is a warning or an error.

| Agent | What its maker allows | What Turnery does |
| --- | --- | --- |
| Codex | Local or open-source apps may use Codex app-server sign-in; commercial or hosted services may not ([Codex App Server](https://learn.chatgpt.com/docs/app-server)). | Runs the person's own `codex` (signed in with `codex login`) through `@agentclientprotocol/codex-acp` (Apache-2.0). Turnery is free, open source and runs on the person's computer. If Turnery were ever sold or hosted, it would have to switch to Sign in with ChatGPT. |
| Claude Code | Running it inside another product needs the Commercial Terms; the program must stay unmodified, its sign-in untouched, and claude.ai credentials may not be collected, stored or passed through ([Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)). | Not offered yet. If added: only the person's own unmodified `claude`, sign-in only through Anthropic, and the feature isn't called “Claude Code”. |
| OpenCode | Open source (MIT); its ACP mode (`opencode acp`) is offered to any ACP client ([ACP](https://opencode.ai/docs/acp/)). | Runs the person's own `opencode`; its sign-in and providers stay its own (`opencode auth login`). Turnery passes its MCP server over ACP and adds one setting through `OPENCODE_CONFIG_CONTENT`: ask before editing files, running shell commands and fetching pages. |
| Others (Gemini CLI, Kimi, Qwen Code…) | Each speaks ACP and signs in its own way. | Check each one's terms before adding it, and add a row here. |

## How it works

```
Claude Code / Codex ──MCP (stdio)──► turnery mcp ──HTTP 127.0.0.1──► Turnery main process: engine ◄──IPC──► window
                     turnery CLI ───────────────────┘                  │ OpenCascade in a worker thread
                                                                      ▼
                                              your project folder: part.turnery.json, part.notes.json
```

- **The engine** (`app/src/desktop/core/engine.ts`) holds the open parts, undo, notes and every command. It does not depend on the platform: the Electron main process and the command line run the same code.
- **The kernel** runs in a Node worker thread (`desktop/src/engine/kernel-thread.ts`), one kernel per part (the 4 most recently used). Switching back to a part reuses its last result, with no rebuild. When the wasm heap goes over 1.4 GB, the thread is replaced and only the current part is replayed; the other parts are rebuilt when they are next used.
- **`turnery mcp`** passes every call to the running app, which is why each step shows in the window. If the app is not open, it starts it (without taking focus). If the app can't start, it runs an engine without a window in its own process: `look` is then drawn by the machine's Chrome or Chromium (see "No desktop" below), and `request_pick` is unavailable.
- **Which window a call goes to, with several open**: the window whose project contains the part or folder. `open_project` on a project that isn't open yet uses an empty window or opens a new one. Calls from a conversation on the start page stay in its window. Otherwise the call stays in the window this agent used last. So two agents working on two projects each get their own window. When a window is closed, its engine is kept as long as an agent has used it in the last 10 minutes (`look` opens the window again); otherwise it is released.
- **Headless mode**: `turnery mcp --headless` (or the environment variable `TURNERY_HEADLESS=1`) starts the app in the background when it isn't running, with no window and no Dock icon; `look` still renders, in a hidden window. Launching Turnery or running `turnery open` brings the window up, and so does an agent calling `request_pick`. After 30 minutes without calls it quits. An app that is already running is used as it is, headless or not.
- **No desktop** (a Linux server, CI, a container, a Mac nobody is logged in to): with no app to start, or with `--no-app`, the engine runs in the process of `turnery mcp` or the command line, and `look` and png exports are drawn by the machine's own Chrome or Chromium, started without a window on the window's drawing code, so the pictures are the same (`src/engine/offscreen.ts`). Turnery doesn't ship a browser: it takes `TURNERY_CHROME=<path>` when set, else `chrome-headless-shell`, `google-chrome`, `chromium` and the like on `PATH`, else the usual install places. Without one, `look` says what to install; everything else works. On a Mac the app starts only for the person logged in at the screen (their ssh sessions included); for anyone else the engine runs in-process like this.
  - Linux has no app: run the command line from the build output with Node 22 or later, `node dist/cli.mjs` (build `desktop/`, or copy `Turnery.app/Contents/Resources/app/dist` from a Mac).
  - A local agent can use Turnery on another machine by starting the server over ssh, for example `claude mcp add turnery-remote -- ssh <host> 'cd ~/work && /Applications/Turnery.app/Contents/Resources/bin/turnery mcp --headless'`. The pictures come back in the tool results; the paths are the remote machine's.
- **Every edit counts, whoever makes it**: the agent, you in the window, or the file itself (an editor, git). Every change is recorded under “Activity” (动态) and can be undone. On the agent's next call, the result starts with “自你上次调用以来，用户改了：W 40 → 45” (since your last call, the user changed: W 40 → 45), so it does not change your edit back.
- **Version history** (the desktop app only): a project keeps its history in `<project>/.turnery/history.git`, a git repository worked on with isomorphic-git (nothing to install; `.turnery/.gitignore` hides the folder from your own git, and nothing is made in the project's own `.git`). A version is saved when an agent's turn ends (an outside agent in the chat window or the built-in assistant), about 30 seconds after the last write to the project, when the project is switched or closed or the app quits, and when you choose “Save a version…” (your own note, optionally a milestone). Its line comes from what changed (“fan：参数 W 40 → 45；加了「圆角1」”) and the version records who changed it (you, an agent, the assistant, or the file). It holds models, shared parameters, notes, `turnery-project.json` and imported files (STEP, STL, OBJ, SVG, DXF, PNG, JPG up to 50 MB), not `exports/` or hidden folders; one process saves at a time (`.turnery/history.lock`, taken over after 2 minutes). The lower half of the activity panel lists the versions: a click opens one read-only (unpacked with what it needs under `.turnery/versions/<this window's own folder>/<version>/`, a banner with “Back to now” and “Restore this version”, and the differences in parameters and steps); the ⋯ of a row restores everything or only the open file. A restore saves the present first, writes the old files back the way any edit is made (an open file undoes with ⌘Z, and the open file's undo step brings the closed ones back too), keeps files made after that version, and saves “Restored to …”; history is never rewritten. A file is overwritten only when what it holds now is already in the history (one too big to be saved, or saved by another process at that moment, is listed and left alone); a target that really lies outside the project (a folder that is a link elsewhere) refuses the whole restore; a file someone else saved during the write counts as not restored. A preview reads that version's own shared parameters, parts and STEP files (what it lacks is named in the differences, and read as it is now), and the unpacked copies are removed when you leave the preview, look at another version, or close the project: only this window's own, since each Turnery process (a window, a `--no-app` call) has its own folder, and a folder nobody has touched for a day is cleared when a project is opened. Without an open project (the command line with `--no-app`), `history` and `restore_version` find the project from `--part` or the folder they run in. A whole version id matches exactly; a short one only when it fits a single version, and from then on the version is read by its whole id. The status bar says “Version saved · 3 min ago” or “Changes since the last version” (the files themselves are always saved). Agents have `history` and `restore_version`; the website's workbench has none of this.
- **Component library** (the desktop app only): parts and assemblies kept to be used again. The local library is `~/.turnery/library/`, and each shared space's `library/` folder is a library too (pushed to the space when you save to it); other folders are added (in the “Save to the library…” dialog) and kept in `~/.turnery/library.json` (`{ "folders": [...] }`). A component is a folder whose entry file is the `*.turnery.json` or `*.turnery-asm.json` named like the folder (else the only model file there), or a model file in the library's top folder; its name, category, part number and tags are the `info` of the entry file, with no list kept beside it, and `preview.png` in the folder is its picture (made when it is saved, when the window can draw one). “Save to the library…” in a file's ⋯ menu copies the file and everything it reads, with the shared parameters written into each file (the project's `.params.json` doesn't go along). “From the library…” under 「+ 零件」 in an assembly lists them with search, category and thumbnails, and the standard parts (screws, nuts, washers, heat-set inserts, by size) as a shelf of their own. A component goes into the project as a copy in `lib/<name>/` with a `.turnery-origin.json` (`library`: the library's id, the content hash and the files it was copied with); one that is already there with the same hash is used as it is, not copied again, but only while all its files are there as they were copied (a file renamed or changed in the project makes it another copy). References in a saved component are always relative to the file that holds them, and one that is not all there (a file it names is missing, deeper than 6 folders, or beyond 200 files; a single file that names a shared parameter file) is refused with what is missing. Nothing is written outside the project (a `lib/` that is a link elsewhere refuses the insert or update). When the library's version has another hash, the component's row in the structure says “A newer version is in the library”: a click lists what differs and, once confirmed, overwrites the copy in `lib/` (with a warning when the copy was changed in the project, and the files of your own it would overwrite listed). What you confirm is what is applied: if the library or the copy changed after the list was shown, nothing is written and the new list is shown to confirm again. When the copy was changed in the project (or a file of your own is in the way), every file that would be overwritten must already be in the version history (else nothing is updated, and the files are named); an untouched copy holds only the library's old version and is always updated, and an update is refused when the library's entry file was renamed (remove the part from the assembly and put it in again). Clearing the category or tags in the save dialog clears them in the library's copy only. Agents have `library_search`, `library_insert` and `library_save`; the website's workbench has none of this.
- **Discovery**: on launch the app writes its port and a random token to `~/.turnery/engine.json` (mode 600) and how to start itself to `~/.turnery/app.json`. It listens on 127.0.0.1 only and checks the Host header.

## Tools for the agent (54)

| Group | Tools |
| --- | --- |
| Parts and assemblies | `guide`, `open_project` (a folder as a project; `create` makes an empty assembly and parameter file, `title` and `brief` say what it is and what was settled), `list_projects` (every project on this computer and in the shared spaces), `open_part` (a part `.turnery.json` or an assembly `.turnery-asm.json`; with `context`, you edit the part inside the assembly, with the other parts shown translucent around it), `list_parts` (every assembly and part in the project), `get_state`, `share_params` (several parts share one parameter file `*.params.json`), `template` (lists the template library, or copies a template into a new project and opens it), `open_package` (a `.turnery` package into a new project, checked first), `move_file` (move files or folders of the project into another folder, references follow; `archive` is archiving), `set_info` (write part info: part number, material, supplier…; for a bought-in or standard part, `component` names its row in the assembly) |
| Modeling (the same as the web workbench) | `set_params`, `sketch`, `extrude`, `revolve`, `fillet`, `chamfer`, `shell`, `hole`, `linear_pattern`, `circular_pattern`, `mirror`, `sweep`, `loft`, `draft`, `split`, `rib`, `edit_feature`, `delete_feature` |
| Modeling only in the desktop app | `import`: reads a STEP file (the official model of a dev board or component), as a reference body by default; `component`: places a part file, a sub-assembly, a STEP file or a standard part (`standard`: ISO screws, nuts, washers, heat-set inserts) in an assembly, positioned with `rotate` / `at` or with `mates` (face to face, flush, concentric; select several holes and it places one in each); `thread`: real thread geometry (external and internal, M2–M12 coarse or a custom pitch, with optional print clearance). The modeling tools also take a few more forms: when adding material, a new name in `part` makes a new part; `mode: "intersect"` intersects; `revolve.start` / `symmetric`; `spline` sketch points and corner fillets `r`; `extrude.onto` engraves at an even depth along a plane or a cylinder; `fit: "insert"` on `hole` for heat-set insert holes; `outer` when selecting edges (only the outer loop of the face) |
| Whole-tree edits | `set_tree` (with `base_rev` to avoid overwriting), `move_feature`, `undo`, `redo` |
| Seeing | `inspect`, `look` (images of views rendered by the window; `focus` close-ups, `section` cuts, `dir` any direction, `hide` to hide parts; adds a close-up on its own when the last change was small; the result gives the scale), `measure` (between faces, edges, features and parts; gives coordinates) |
| Checking and delivering | `check` (the same requirement check list as the web workbench: stored in the part and re-measured on every rebuild; the desktop app adds `position` coordinates, `gap` the distance between two things (`max: 0` = must touch), `clearance` and `interference`, the last two against reference bodies or parts), `export` (step / stl (several parts are zipped) / py / json / bom bill of materials, standard parts counted together by size / turnery, a package to share) |
| History (desktop app) | `history` (the saved versions; with `version`, what one changed and how it differs from now), `restore_version` (the whole project or one file) |
| Component library (desktop app) | `library_search` (the local library, added folders, the shared spaces' libraries and the standard parts), `library_insert` (a component into the assembly: copied once into `lib/`; a standard part by `standard`), `library_save` (a part with what it reads into the local library) |
| Shared spaces (desktop app) | `space_list` (the spaces on this machine and where the current project stands), `space_projects` (a space's projects), `space_open` (open one), `space_sync` (bring teammates' changes in; pushing waits for you to confirm in the window) |
| Working with you | `get_notes`, `resolve_note`, `request_pick` (asks you to click a face or an edge in the window and waits until you do), `show` (highlights something in the window for you) |

The result of every step flags common problems: new material that doesn't connect (with the distance), material touching only at an edge or a point, tiny sliver faces, narrow gaps (two facing faces less than 1 mm apart with nothing between them), thin walls (under 0.8 mm), and a new part overlapping another. A feature added without `after` goes before any text features at the end.

In the tool list (MCP `tools/list`), the schemas for selecting faces, edges and datum planes are written once per tool (`$defs` + `$ref`), and `set_tree` only describes its format and leaves validation to the engine. `not` in a selector only says “same fields as above”, and other structures that appear twice in one tool (the points of paths and polylines, the two ends of a distance) are also written once. The whole list is about 68,000 characters (about 240,000 at first, 87,000 in 0.5.1).

How assemblies are written and the rules for them are in the MCP instructions too (the “Parts and assemblies” section; `guide` reads it).

The full guide is in the MCP instructions (`guide` reads it too); the coordinate conventions and selector syntax are the same text as the web workbench's prompt.

## Packages and templates

- **A package to share**: Export → “Export package (.turnery)…” (or `export` with `format: "turnery"`) puts the open part or assembly and every file it reads (its parts, shared parameter files, STEP models) into one `.turnery` file, with a picture of it. Notes left in the window, chats and the rest of the folder stay out. The format is described in [`docs/dev/file-format.en.md`](../docs/dev/file-format.en.md).
- **Opening one**: double-click it, or open it from File → Open…. It is checked whole first (a package from a newer Turnery, paths that leave it, files that aren't a model, trees beyond the limits are refused and write nothing), then its files become a new project in `~/.turnery/projects`, named after its title. An agent does the same with `open_package`.
- **Templates**: the welcome page lists the template library ([`templates/`](../templates), carried in the app); a template opens as a new project, in the window's language. Agents list and use them with `template`. How to add one: [`docs/dev/templates.en.md`](../docs/dev/templates.en.md).
- **Files from a newer Turnery**: a part, assembly or package saved by a Turnery that writes a newer file format says which version it needs, and this one doesn't open it or write to it.

## Command line

```bash
turnery help
turnery tools                                          # the MCP tools; turnery tools look gives one in full, with its parameter schema
turnery call guide                                     # the guide MCP sends as its instructions
turnery call open_part path=box create=true
turnery call set_params '{"set":{"L":80,"W":50}}'
turnery call sketch @sketch.json --part box            # parameters from a file; - reads them from stdin
turnery check box '{"items":[{"id":"size","said":"80×50×30","kind":"size","expect":[80,50,30]}]}'
turnery check box                                      # measures the saved checks again; no window needed, exit code 1 on ✗
turnery export box out/box.step
turnery look box -o shots/                             # opens the app if it isn't running; without one, Chrome draws
turnery look box section.plane=XZ size=large -o shots/ # any look parameter
turnery setup                                          # prints the commands that connect each agent
```

- **The same as MCP**: `turnery call <tool>` takes the tool's parameters and prints the text the MCP tool returns; exit code 1 when it fails. Like `turnery mcp`, it uses the running app and starts it when it isn't running (without taking focus); `check` and `export` compute without the window instead (`export` starts the app for png). Pictures are saved as PNG files (in `-o <dir>`, else a new temporary folder; `turnery look` defaults to the current folder), named by view (`box-iso.png`, `box-closeup.png`…), and their paths follow the text. `--json` prints the whole result, with the images and `files`.
- **Parameters**, the same for `call`, `check`, `export` and `look`: JSON (`'{"a":1}'`), `@file`, `-` (stdin), or `key=value` (values parsed as JSON, else text; `a.b=1` nests). `key=value` can follow any of the first three to change single values.
- **Which part**: runs of `turnery` from one folder are one session, like one MCP connection: they go to the same window and act on the part last opened with `open_part`. `--part <file>` names a part; when two agents work in one folder, give each its own `TURNERY_SESSION=<name>`. Without the app (`--no-app`, or when it can't start), each run stands alone: pass `--part` every time.
- `--headless`: starts the app in the background when it isn't running, without a window (see headless mode above).
- `--no-app`: doesn't connect to the app and computes in its own process (for servers, CI and scripts; name the part with `--part`; `look` is drawn by Chrome or Chromium, see "No desktop" above). The environment variables `TURNERY_NO_APP=1` and `TURNERY_HEADLESS=1` do the same for MCP and the command line. `--no-app` is what `--headless` used to mean; it was renamed in 0.5.0.

## Development

```bash
cd app && npx vitest run src/tests/unit/desktop.test.ts   # the engine's unit tests (real kernel)
cd desktop && npm run check                               # type checks for the main process, engine, MCP and CLI
npm test                                                   # unit tests: updater, CLI arguments, setup --link
npm run build && npm run parity                            # MCP and the CLI list the same tools and return the same results
node scripts/verify-window.mjs                             # headless Electron with an isolated profile, checks settings, right panel and library height
node scripts/smoke-mcp.mjs                                 # a run through the official MCP client (no app; look drawn by this machine's Chrome when it has one)
node scripts/smoke-mcp.mjs --app                           # against the running app, including look and show
TURNERY_HOME=/tmp/turnery-dev npm start                    # kept apart from the installed Turnery (the single-instance lock and ~/.turnery both move to this folder)
npm start -- --remote-debugging-port=9223                  # then:
node scripts/cdp.mjs shot out.png                          #   screenshot the window (several windows: TURNERY_CDP_WINDOW=<n>, listed by cdp.mjs windows)
node scripts/cdp.mjs click 520 470                         #   click in the window (CSS pixels)
../.venv/bin/python -I resources/logo/make-logo.py         # regenerate the logo (SVG, the path for the website, favicon)
python3 -I scripts/make-icons.py                           # make the app icons from the logo
```

Where the code is:

| Where | What |
| --- | --- |
| `app/src/desktop/core/` | The engine, the command table (MCP and the CLI are generated from it), checks, notes, change summaries, protocol types |
| `app/src/desktop/` | The window: reuses the web workbench's viewport, feature tree, parameter, measuring and section components |
| `app/vite.desktop.config.ts`, `app/desktop.html` | The window's build entry |
| `desktop/src/main/` | The Electron main process, preload, the connect commands |
| `desktop/src/engine/` | The kernel thread, files, `~/.turnery`, the local HTTP server, connecting to the app or a windowless engine, and the headless browser that draws its pictures |
| `desktop/src/mcp/`, `desktop/src/cli/` | `turnery mcp` and the `turnery` command line |

## Known limitations

- macOS packages only (arm64 and x64).
- The interface and agent text are available in Chinese and English. Tool names and fields stay in English. See [how language is chosen](../docs/i18n.md).
- No “code feature”: shapes the feature tree can't express can't be made yet.
- Mates only place parts (computed once, in order). They are not a constraint solver, and there is no motion. Standard parts are metric coarse M2–M12 only, and screw threads are drawn as plain shanks.
- A real thread takes a few seconds and adds many faces, so put it last. The build123d export leaves threads out (build123d has no thread command of its own).
- Faces of an imported STEP can be selected to measure, check, sketch on and drill (put the import's id in `of` in the selector), but can't be clicked in the window yet, and `extrude`'s `until` can't grow up to them yet. STEP faces have no stable names, so they are selected by position and direction only. `mode: "cut"` subtracts the component's own shape; to leave a clearance, enlarge it somewhere else first.
- `request_pick` waits at most 280 seconds per call. If nothing is clicked by then it returns; the agent calls it again with the same prompt to keep waiting, and a click in between is not lost.
