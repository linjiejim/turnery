# Contributing

English · [简体中文](CONTRIBUTING.zh-CN.md)

> Code is MIT and lesson text and docs are CC BY 4.0; by contributing you agree to license your contribution the same way.

Bug reports, typo fixes, corrections, new lessons and new teardown models are all welcome, in English or Chinese. This guide covers how to run things, what to check before you open a pull request, how the two languages work, and why every content correction needs a source.

## Run it

You need:

- Node.js 22 (CI uses it; 20 or later usually works).
- Python 3.11 or later, only if you change `models/`.

The website, the browser workbench and the desktop window's interface all live in `app/`:

```bash
git clone https://github.com/linjiejim/turnery.git
cd turnery/app
npm ci
npm run dev         # http://localhost:5287, English pages under /en
```

The baked teardown models are committed in `app/public/models/`, so front-end work needs no Python.

The desktop app (Electron, the MCP server and the CLI) lives in `desktop/` and builds the window from `app/`:

```bash
cd desktop
npm ci
npm run build                         # desktop/dist
TURNERY_HOME=/tmp/turnery-dev npm start   # opens the window, apart from an installed Turnery
```

Point your agent at the build you are working on with `node desktop/dist/cli.mjs mcp` instead of the installed app (see [`desktop/README.md`](desktop/README.md)).

## Repository layout

```
app/                 The website: React 19 + Vite 8 + TypeScript + Tailwind v4 + three.js r187
  src/three/         A small CAD viewport: on-demand rendering, theme colors, view cube, sections, baked-model loading
  src/content/       The course (lessons/), commands and terms, the syllabus
  src/studio/        The workbench (shared by the site and the desktop app): tree format, in-browser kernel (Worker), agent tools and prompts
  src/desktop/       The desktop app's engine core (core/) and window
  e2e/               Playwright smoke tests
  public/models/     Baked models (manifest.json + one GLB per parameter set)
desktop/             The desktop app: Electron main process, MCP server and turnery CLI, packaging
templates/           The template library: ready-made models people start from (docs/dev/templates.en.md); the sensor enclosure opens on first launch
plugin/              Claude Code / Codex plugin: the MCP server and the build-part skill (.claude-plugin/marketplace.json is at the root)
packages/turnery-mcp/  The npm launcher listed in the MCP Registry: finds the installed Turnery and starts its MCP server
connectors/          Packaging for the WorkBuddy connector
models/              build123d model sources and the baker turnerybake
docs/
  how-it-works.en.md How the desktop app works, the tools, and similar projects
  course.en.md       The parts of the course and the website's technical choices
  media/             Images and the intro animation used by the README
  dev/               Writing lessons, models and the workbench
  research/          Research report (one of the sources behind the course)
  DESIGN.md          Design rules (based on jim-uiux)
  deploy.md          Deployment
spikes/              Measurements of the in-browser OCCT kernel (replicad)
```

Most of `docs/` is in Chinese; the pages linked from the README have an English version (`*.en.md`).

## Before you open a pull request

```bash
cd app
npm run check       # types, oxlint, design guards, unit tests
npm run build       # production build, plus one prerendered HTML page per route
npm run e2e         # Playwright, when you changed something on screen
```

```bash
cd desktop
npm run check && npm test && npm run build && npm run parity
```

CI runs the same steps; all of them have to pass.

### End-to-end tests

`app/e2e/` walks through every lesson (with the play bar, from step 1 to the idea card, then finishing it) and every teardown (step by step, switching parameters, assembly playback and explode), then the home page, the learning path, the atlas and the glossary. Lessons are found from `src/content/lessons/index.ts` and models from `public/models/index.json`, so new content needs no new test. A page error, a `console.error` or a blank canvas fails the test; failure screenshots are named by route, in `test-results/` and `npx playwright show-report`.

- The first time, install the browser: `npx playwright install chromium`. If the download is slow, set `PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`; if it still fails, use your Google Chrome: `E2E_CHANNEL=chrome npm run e2e`.
- Run some of them: `npx playwright test -g revolve`; watch them: `npm run e2e:ui`. Set `E2E_PORT` when the port is taken.
- WebGL renders on SwiftShader, in software, so no GPU is needed.
- CI (`.github/workflows/ci.yml`) runs by what a pull request changes (`app/e2e/select.mjs`): nothing under `app/`, no app checks; otherwise check, build and the smoke set (the tests with no `@full` tag) plus the lessons and teardowns it touches; when it touches what every lesson runs through (the renderer, the player, the walk itself, the dependencies), all of them. The tests are dealt out over several jobs (`app/e2e/shard.mjs`; locally: `node e2e/shard.mjs 1/3`). Everything also runs nightly on main (`e2e-full.yml`), and running CI by hand on a branch runs everything. The deploy (`deploy.yml`) doesn't test again. On failure the report is uploaded as a `playwright-report-<n>` artifact.
- In CI, check builds the templates on the kernel only where the change can break them: all of them when it touches the kernel, the engine or the dependencies, otherwise just the template folders it changes (`TURNERY_TEMPLATES`, [docs/dev/templates.en.md](docs/dev/templates.en.md)). Locally `npm run check` builds them all.

- oxlint with zero warnings.
- The design guards (`app/src/tests/design`) stop raw color values, font sizes under 12px and hand-rolled popovers.
- The i18n guard stops a `t()` pair whose English half still has Chinese in it.

### Screenshots and recordings

Anything visual gets before/after screenshots in the pull request. If you can push to this repository:

```bash
node .github/scripts/pr-assets.mjs 12 before.png after.png demo.mp4   # 12 is the PR number; draft before the PR exists
```

The script commits the files to `refs/pr-assets/pr-12` in this repository and prints markdown to paste into the PR description: portrait images 240 wide, three to a row, landscape ones 460 wide, two to a row, file names as captions. The links are pinned to a commit SHA, so later uploads don't break them.

- The ref isn't under `refs/heads`, so `git clone` and `git fetch` don't download it and the repository doesn't grow (`git clone --mirror` does fetch it). Your working tree and index are left alone. It needs only Node and git, no `npm ci`.
- png, jpg, webp, gif, mp4 and mov, up to 50 MB each. Videos become an embedded GIF through ffmpeg (`brew install ffmpeg`) plus a link to the original; without ffmpeg there is only the link.
- **Uploads are public forever.** Anyone with the link can open them, old refs aren't cleaned up, and deleting one doesn't guarantee the file stops loading. Nothing from real users, no keys, tokens or local paths in what you upload.
- It needs push access to this repository. From a fork, drag the images into the pull request's text box on GitHub as usual.
- Claude cloud sessions can only push `refs/heads/*`. When the push is refused, the script pushes a temporary branch `pr-assets-inbox/<PR number>-<random>` instead, and the [PR assets inbox](.github/workflows/pr-assets-inbox.yml) workflow moves the files to `refs/pr-assets/pr-<PR number>` and deletes the branch. CI ignores these branches. The printed links work as soon as the push is done, and after the move.
- To list what a PR has uploaded: `git fetch origin refs/pr-assets/pr-12 && git ls-tree -r --name-only FETCH_HEAD`.

## MCP and the command line

An agent reaches Turnery over MCP (`turnery mcp`) or through the command line (`turnery tools`, `turnery call`), and both give it the same thing:

- A new tool goes in the command table (`app/src/desktop/core/catalog.ts`); MCP and the command line both list it from there. Never add a tool to only one of them.
- Whatever happens around a call (when to start the app, which calls need the window, a note added to the result) goes in `desktop/src/engine/agent-call.ts`, which both use. `desktop/src/mcp/server.ts` and `desktop/src/cli/cli.ts` only put the result in their own form.
- What MCP carries that a shell can't, the command line turns into files or text: images become PNG files listed after the text, the MCP instructions are `turnery call guide`.
- The shortcuts (`check`, `export`, `look`) take the tool's full parameters, written the same way as for `call`.
- `npm run parity` (in `desktop/`, and in CI) drives the built `turnery` both ways and fails when the tool lists, the guide or the results differ.

## Two languages

The interface exists in Chinese and English: the website's English pages are under `/en/…`, and the desktop window follows the system language by default. The gear in the status bar opens Settings, where you can change it. How it works and what is and isn't translated: [`docs/i18n.md`](docs/i18n.md). The rules you'll meet most:

- Every string on screen is written as a pair where it's used: `t("回到最新", "Back to latest")`. Keep the Chinese exactly as it is (tests match it) and put the English next to it.
- Text for the agent or a model (the MCP guide, tool descriptions, tool results, kernel and engine messages, system prompts) is written with `ta("中文", "English")`, which follows the agent's language, not `t()`. Keep output that code parses (✓ ✗ ⚠ prefixes, line layout) the same shape in both.
- Lessons and cards carry both languages in place (`byLocale(<>中文</>, <>English</>)` for rich text; 「先猜再看」 options in the same order in both). The course catalog and the teardowns' narration are overlays in `app/src/content/en/`; a re-baked model with new text needs its English there too.
- English copy: sentence case, short sentences, verbs on buttons, no "Please". Chinese copy: short sentences, 「」 quotes, a space between Chinese and Latin text or numbers, buttons as verb + object in six characters or fewer.

## Write a lesson

Full guide: [`docs/dev/lesson-authoring.en.md`](docs/dev/lesson-authoring.en.md). In short:

- A lesson is two files in `app/src/content/lessons/`: `<id>.scene.ts`, the scene controller, and `<id>.tsx`, the steps (label, narration, the change to act out, the parameters to turn), and the idea card.
- Start from `sketch-to-solid` (the model played lesson) or `revolve` (the simplest scene).
- Lessons play like a film you can stop: 4–8 steps, one concept each; every step turns the camera to what matters, acts its change out and says why in a sentence or two (narration by `scripts/voice/build.py`, which needs the maintainer's MiniMax key: on pull requests from forks CI only warns about narration, and a maintainer rebuilds it before merging). Paused, the step's parameters can be turned, and turning one too far shows how it fails.
- An idea card at the end instead of a quiz: the order to build it in, what to ask an agent, what to check in what comes back.
- In dev mode open `/learn/lesson/<file name>`; register it in `lessons/index.ts` (and its English title in `content/en/lessons.ts`) before it ships.

## Write a teardown model

Full guide: [`docs/dev/models.en.md`](docs/dev/models.en.md).

Models are written in [build123d](https://github.com/gumyr/build123d) under `models/parts/<id>.py` or `models/assemblies/<id>.py`, and baked offline into GLB by `turnerybake`:

```bash
python3 -m venv .venv
.venv/bin/pip install -r models/requirements.txt
cd models && ../.venv/bin/python -m turnerybake <id>    # bake one model
```

- Put `# @step <id>` before each feature and call `r.solid` or `r.sketch` once after it.
- A parameter combination that fails is teaching material: give it a `failures` explanation.
- Re-bake after changing a model and commit the changes in `app/public/models/<id>/` with it.

## Design rules

The interface is built on jim-uiux; this project's own conventions are in [`docs/DESIGN.md`](docs/DESIGN.md). The ones that come up most:

- **Color**: semantic tokens only (`bg-primary`, `text-muted-foreground`, `--scene-*`), never color values. The 3D scene reads its colors from the theme tokens too.
- **Type**: the type scale only (`text-caption` and up), nothing under 12px; weights 400 / 500 / 600.
- **Popovers**: use the dialogs, drawers and popovers in `components/ui/`, never your own. Changes to `components/ui/` follow jim-uiux upstream: open an issue first.
- **Coordinates**: Z is up; when you mention SOLIDWORKS, say that it defaults to Y up.

## Issues, pull requests and docs: what goes where

Features to build and things to discuss go in Issues, not in design documents in the repository. The process goes stale; Issues and pull requests carry their own dates and state, and closing one archives it. The docs in the repository should be right at any moment.

- **Issue**: what to do, why, and how to tell it's done; the discussion and the decision go here too. Label it `discussion` while it isn't settled, and take the label off once it is.
- **Pull request**: how it was done, how it was checked, and where it differs from the Issue. Write `Closes #N` in the description so merging closes the Issue. Small fixes don't need an Issue.
- **Commit message**: why this change is made this way.
- **Docs in the repository**: only what is true now: how to use it, how to contribute, how the code is laid out, the rules to keep. A pull request that changes behavior changes the docs in the same pull request.
- **Code comments**: why the code is this way, said in the comment itself. To point at background, give the Issue or pull request number (`#123`) or a doc that describes how things are now (`docs/dev/`, a README), never a plan or a record of the process.

Not in the repository: dated plans and progress, status lines such as "waiting to merge", branch names, who said what and when. A decision that constrains later code becomes a rule plus one sentence of why, in the doc it belongs to (for example, in [`desktop/README.md`](desktop/README.md) under "Outside agents", that Turnery never touches an agent's credentials).

## Commits

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), one change per commit. The history is mostly written in Chinese; either language is fine for yours.

```
fix(app): bring the part closer in the first step of the 3D printing lesson
feat(content): add the "tolerances and fits" lesson
docs: add the license and third-party notices
```

- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`.
- Scopes: `app` (website, workbench, window), `desktop` (Electron, MCP, CLI), `turnery` (the app as a whole, releases), `content` (lesson text, terms, curriculum), `models` (models and the baker), `ci`.
- The body says why. For a content correction, the body carries the source.
- `feat`, `fix` and `perf` subjects are the first draft of the desktop app's release notes ([`desktop/README.md`](desktop/README.md#releasing)), so say what changed for the people using Turnery, not which component you touched.

## Content corrections need a source

What the course says about engineering is learned as the right answer, so every correction has to be traceable.

1. **Open an issue first** with the "Content correction" template: which lesson and step, what it says now, what it should say, and the source.
2. **Sources, most trusted first**:
   - **The standard itself**: GB/T, ISO, ASME… with number, year and clause, e.g. "GB/T 4457.5-2013, clause 4.1".
   - **The software's official help**: software, version and interface language, with a link, e.g. "SOLIDWORKS 2022 Help (English) · Sheet Properties".
   - **Published textbooks and handbooks**: title, edition and page.
   - **Forum posts and blogs**: supporting evidence only, never the only source.
3. **When a command's name differs between versions or languages**, say which version, or write "varies by version"; don't generalize from one.
4. **Once merged**, the source goes in the commit body, and where useful in a comment next to the text ("see GB/T 14692").

Suggestions without a source are welcome too, and we will look into them, but the lesson text won't change until there is one.

## Security

Please don't report security issues in public issues: see [`SECURITY.md`](SECURITY.md).

## License

Code is under MIT ([`LICENSE`](LICENSE)); lesson text and docs are under CC BY 4.0 ([`LICENSE-content`](LICENSE-content)). When you add a third-party dependency or asset, add its license and link to [`THIRD_PARTY.md`](THIRD_PARTY.md). Dependencies whose license isn't compatible with MIT (a GPL library bundled into the site, for example) can't be accepted.

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).
