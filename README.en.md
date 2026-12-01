<p><img src="desktop/resources/icon-64.png" width="64" alt="Turnery"></p>

# Turnery

**Your agent builds. The kernel checks. You steer.**

[简体中文](README.md) · English · [Download for macOS](https://github.com/linjiejim/turnery/releases/latest) · [The course](https://turnery.linjiejim.com/en) · [Try it in the browser](https://turnery.linjiejim.com/en/studio) · [Example](examples/sensor-enclosure)

![Every number in the request lands on the part, then in a check the kernel measures](docs/media/turnery-intro-en.gif)

<sub>A 27-second animation of the idea, not a screen recording. With sound: [`turnery-intro-en.mp4`](docs/media/turnery-intro-en.mp4).</sub>

Turnery comes in two parts:

- **A desktop app.** Claude Code, Codex or any other MCP agent on your machine calls forty-odd modeling tools; an OpenCascade kernel computes the geometry. You watch every step in a 3D window, change parameters, and leave notes on faces. What the agent hands you is a feature tree you can read, change and check.
- **A course.** Interactive lessons on how parametric modeling thinks. Not where to click, but how an object gets built, one step after another.

## Why

Learning CAD is mostly learning where the buttons are: which menu, whether you pick the face or the command first, what each field in the dialog means. Every package has its own, and you learn it again when you switch. Yet what you want to say was never a click order. It is an idea: how big the box is, how thick the walls are, where the holes go, and what should follow when a size changes.

Agents can do the clicking now, but the problem has only changed shape. Ask a model for a part and you get a mesh, which you can't edit, only regenerate and hope the rest stays the same; or a script, which you can edit if you read the code, while nothing tells you the holes are still where you asked. Between you and the agent, something is missing: a thing both of you can read and change, with someone measuring whether it does what you asked.

Turnery gives your time back to the idea:

- **You own the intent and the judgment:** what you want, what is wrong, which way to change it.
- **The agent does the work:** it turns a sentence into sketches, extrusions, shells and holes, one step at a time.
- **The kernel owns the facts:** sizes, wall thickness and hole positions are measured by OpenCascade, not claimed by the agent.

And the whole thing stays live. The model previews in real time and a changed parameter shows at once; when something is off, you write a line on that face, and the agent's next turn knows exactly where you mean.

## The idea

### What you get is a feature tree, not a mesh or a script

| You get | What happens when you say "make the walls 3 mm" |
| --- | --- |
| A mesh (text-to-3D) | Nothing to edit. Generate again and hope the rest stays the same. |
| A script (OpenSCAD, CadQuery…) | Editable, if you read the code and it still runs. Nothing tells you the holes are still where you asked. |
| **A Turnery feature tree** | Change `t` from 2 to 3. Everything that referenced it follows, and the check "2 mm walls" turns red because that is not what you asked for. |

The feature tree is one JSON file: named parameters, and ordered features that each say why they exist. It diffs, it goes in git, and you can open it a month later and change the wall thickness.

```json
{
  "id": "posts",
  "name": "螺丝柱",
  "intent": "柱子从内底一直长到内顶:分型后下半段装热熔螺母,上半段让螺钉穿过。改总高时柱子跟着变",
  "op": "extrude",
  "sketch": "sk_posts",
  "until": "next"
}
```

The example was built in Chinese, so its names are too. The `intent` reads: "the posts run from the floor to the ceiling; after the split the lower half takes the insert and the screw passes through the upper half. They follow the overall height." Set `H` from 28 to 40 and the posts grow to 36 mm on their own, because the feature says "until the next face", not "24 mm".

### Whether it meets the request is measured by the kernel

Every number you give becomes a check: outer size, wall thickness, hole count and diameter, whether parts touch, clearance to an imported board. After every change the kernel measures them again. The agent does not have to trust its own arithmetic, and neither do you.

![The Turnery window: with the walls changed to 3 mm, the check list flags "2 mm walls"](docs/media/window-check-en.png)

### When words are not enough, point

Click a face and write "make the USB-C opening 1 mm wider". The agent's next call sees the note with the face, the feature it came from and a selector that picks exactly that face. The other way round, when the agent is not sure which face you mean, it asks you to click it.

![Leaving the agent a note on the front wall](docs/media/window-note-en.png)

## The desktop app

The request, in one message:

> Build a sensor enclosure with turnery: 80×50×28, 2 mm walls, R6 corners. Split it into a base and a lid, held by four M3 countersunk screws into heat-set inserts. USB-C opening in the front wall, five vent slots and "TURNERY" engraved on the lid. Check the dimensions and take a look when you are done.

Fifteen tool calls later the enclosure has grown feature by feature and all five checks pass. A follow-up, "no plain butt joint at the seam, make a lip", took ten more: a lip, its groove, shadow lines and a sixth check. The result is [`examples/sensor-enclosure`](examples/sensor-enclosure), which Turnery opens the first time it starts.

![The enclosure, one feature at a time](docs/media/feature-tree-steps.png)

### Install

1. Download `Turnery-<version>-arm64.dmg` (Apple silicon) or `-x64.dmg` (Intel) from [Releases](https://github.com/linjiejim/turnery/releases/latest) and drag Turnery to Applications. It is signed and notarized, so macOS opens it straight away, and it keeps itself up to date.
2. Connect your agent. The plugin is the easiest way: the MCP server plus a skill that tells the agent when and how to use it.

   Claude Code:

   ```
   /plugin marketplace add linjiejim/turnery
   /plugin install turnery@turnery
   ```

   Codex:

   ```bash
   codex plugin marketplace add linjiejim/turnery
   ```

   ```bash
   codex plugin add turnery@turnery
   ```

   WorkBuddy: add the plugin marketplace `linjiejim/turnery` with **+** on the Plugins page, then install `turnery`. For any other MCP client, "Connect an agent" in the window shows the command for your machine.
3. Tell the agent what to build. Start with "use turnery to…".

No agent? The window's Chat runs the same tools with a model and key you pick (DeepSeek, OpenRouter, Anthropic, OpenAI, Gemini, a local Ollama and more). It can call Turnery's modeling commands and nothing else. With Claude Code or Codex connected, Turnery calls no model and needs no API key.

The tools, the CLI and the internals: [How it works](docs/how-it-works.en.md); the full reference of every tool: [`desktop/README.md`](desktop/README.md).

## The course

[turnery.linjiejim.com](https://turnery.linjiejim.com/en) teaches how parametric modeling thinks, on the same kernel and file format as the desktop app.

It does not walk you through a particular program. Where to click and what the menu is called differ in every package and change every few versions; how an object gets built does not. The course wants you to see three things:

- **How a part comes about:** which sketch first, extrude or revolve, why the fillet goes before the shell. Each step turns the view to where it matters and plays the change.
- **What a parameter does:** pause and change this step's parameters, and the part follows at once. Push one too far and you see how it breaks, and why.
- **How to hand the idea to an agent:** every lesson ends with an idea card: the order to build in, what to tell the agent, and what to check in what comes back.

![A lesson: the draft angle pushed too far, the extrude fails and says why](docs/media/course-lesson-en.png)

<p>
<img src="docs/media/course-teardown-en.png" width="49%" alt="A teardown: the mug built step by step, faces created by this step in blue, faces it changed in orange">
<img src="docs/media/course-learn-en.png" width="49%" alt="The Learn section: the table of contents, five lessons to start with, starting points by background">
</p>

One main line in four stages (space and drawings, parametric parts, assemblies and drawings, design for manufacturing) and two electives (curves and surfaces, product design): 57 hands-on 3D lessons, 24 cards, 12 teardowns of real parts, a command atlas across 8 CAD packages, and a workbench in the browser. All of it is in English and Chinese, with Chinese voice-over. Nothing to install.

What is in each part: [The course](docs/course.en.md).

## Where it stands

0.15, and moving fast. What works: single parts and multi-part assemblies with shared parameters, standard fasteners, real threads, STEP import for building around a board, engineering drawings, the check list, a timeline that replays the model feature by feature, and English and Chinese throughout: the window, the website and course, and what the agent reads.

Not yet: builds are macOS only (Windows and Linux are planned); no sketch constraint solver in the modeling tools; mates place parts once, in order, with no motion; faces of an imported STEP can't be clicked in the window yet. How Turnery compares with similar projects: [How it works](docs/how-it-works.en.md#turnery-and-its-neighbours).

## Contributing

```bash
cd app && npm ci && npm run dev      # the website on http://localhost:5287
npm run check                        # types, lint, design guards, unit tests
```

The desktop app from source, end-to-end tests, writing lessons and teardown models, and the layout of the repository: [`CONTRIBUTING.md`](CONTRIBUTING.md).

- Questions, bugs and ideas: [issues](https://github.com/linjiejim/turnery/issues). Corrections to course content need a source; the template asks for it.
- Security problems: privately, see [`SECURITY.md`](SECURITY.md).
- Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
- What changed in each version: [Releases](https://github.com/linjiejim/turnery/releases).

## License

Code is MIT ([`LICENSE`](LICENSE)). Course text and documentation are CC BY 4.0 ([`LICENSE-content`](LICENSE-content)). Third-party components are listed in [`THIRD_PARTY.md`](THIRD_PARTY.md); OpenCascade (LGPL-2.1 with exception) ships as a separate WASM file.
