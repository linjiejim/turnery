<p><img src="desktop/resources/icon-64.png" width="64" alt="Turnery"></p>

# Turnery

**Your agent builds. The kernel checks. You steer.**

English · [简体中文](README.zh-CN.md) · [Download for macOS](https://github.com/linjiejim/turnery/releases/latest) · [Try it in the browser](https://turnery.linjiejim.com/en/studio?template=sensor-enclosure) · [The course](https://turnery.linjiejim.com/en/learn)

Open-source parametric CAD for Claude Code, Codex and any other MCP agent. Ask for a part in a sentence: the agent builds it feature by feature on an OpenCascade kernel while you watch in a 3D window. What comes back is not a mesh or a script but a feature tree you can read, change and check.

The desktop app runs on macOS. [Open a finished enclosure in your browser](https://turnery.linjiejim.com/en/studio?template=sensor-enclosure) to replay how it was built and change its numbers, with nothing to install and no sign-up.

![Every number in the request lands on the part, then in a check the kernel measures](docs/media/turnery-intro-en.gif)

## What makes it different

- **Point instead of explaining.** Click a face and write "make this opening 1 mm wider". The agent's next call gets that exact face and those words.
- **The kernel measures, the agent doesn't guess.** Every number you give becomes a check (outer size, wall thickness, holes, clearances) that OpenCascade measures again after every change.
- **A feature tree, not a mesh.** One JSON file of named parameters and ordered features, each saying why it exists. Change the wall from 2 to 3 mm and everything that refers to it follows. It diffs, it goes in git.
- **Your team's parts, in your own GitHub repo.** Two people can change the same part and it merges parameter by parameter. [More below](#work-with-your-team).

![A note on the front face: “Make the USB-C opening 1 mm wider”](docs/media/window-note-en.png)

![With the walls changed to 3 mm, the check “2 mm walls” turns red](docs/media/window-check-en.png)

## Get started

1. Download the [macOS app](https://github.com/linjiejim/turnery/releases/latest): `arm64` for Apple silicon, `x64` for Intel. It is signed and notarized, and keeps itself up to date.
2. Connect your agent. In Claude Code:

   ```
   /plugin marketplace add linjiejim/turnery
   /plugin install turnery@turnery
   ```

   In Codex: `codex plugin marketplace add linjiejim/turnery`, then `codex plugin add turnery@turnery`. Any other MCP client: **Connect an agent** in the window shows the command.
3. Say what to build, starting with "use turnery to…". For example: *Build a sensor enclosure, 80×50×28, 2 mm walls, a base and a lid held by four M3 screws, a USB-C opening in the front. Check the dimensions when you are done.* The full request and what it built: [`templates/sensor-enclosure`](templates/sensor-enclosure). Or start from a [template](https://turnery.linjiejim.com/en/templates): ask for “use turnery to start from the knob template…”.

With Claude Code or Codex connected, Turnery calls no model and needs no API key. No agent? The window's chat runs the same tools with a model and key you choose, and so does the chat in the [browser workbench](https://turnery.linjiejim.com/en/studio).

## Work with your team

A shared space is a GitHub repository you own; each folder in it is a project. There is no Turnery server in between.

- **Merged as a model, not as text.** When two people change one part, parameters, steps and requirements are merged one by one, and the result is rebuilt and checked again. You're asked only when both sides changed the same thing.
- **Turnery's tools let the agent pull, not push.** It can bring your teammates' changes in. When there is something of yours to send, a card lists the files and waits for you to click Sync.
- **One component library for everyone.** A part saved to the space's library is there for the whole team, and newer versions are flagged where it's used.

To start, choose **Manage shared spaces…** in the desktop app and sign in with GitHub. You pick which repositories the [Turnery Spaces](https://github.com/apps/turnery-spaces) GitHub App can read and write.

## The course

[turnery.linjiejim.com](https://turnery.linjiejim.com/en/learn) is a free course, in English and Chinese, on how parametric modeling thinks, not where to click in one program: 66 interactive 3D lessons, 30 cards, 12 teardowns of real parts and a command atlas across 8 CAD packages. Each lesson plays like a narrated film you can pause; push a parameter too far and you see how the part breaks, and why. Free, in the browser, nothing to install.

![A lesson: the draft angle pushed too far, the extrude fails and says why](docs/media/course-lesson-en.png)

![The contents of the course: a card per chapter with a drawing and one sentence, the chapter's words drifting over the one being pointed at](docs/media/course-chapters-en.png)

## More courses

Other interactive courses in the same series:

- **[Ohmwork](https://ohmwork.linjiejim.com/en)** · Electronics: simulations and animations you can play with, from voltage and current to sensors, RF and PCBs.
- **[Headroom](https://headroom.linjiejim.com)** · System design (Chinese for now): small models you can drag and tune, the numbers really computed, for queues, caches, retries, replication and sharding.
- **[Descent](https://descent.linjiejim.com)** · How AI works (Chinese for now): from gradient descent to large models and agents. Train a small language model yourself, then take it apart.
- **[Whitespace](https://whitespace.linjiejim.com)** · Interface design (Chinese for now): fix ugly screens one step at a time, with every number measured on the spot.

## Where it stands

Moving fast. It handles parts and multi-part assemblies with shared parameters, standard fasteners, threads, STEP import, drawings, a timeline that replays the model, and one that puts an assembly together step by step. Not yet: Windows and Linux builds, a sketch constraint solver, motion in assemblies.

More: [how it works and why](docs/how-it-works.en.md) · [what is in the course](docs/course.en.md) · [every tool](desktop/README.md)

## Contributing

Lessons, teardown models, translations, fixes and ideas are all welcome, from anywhere. Pick a [good first issue](https://github.com/linjiejim/turnery/labels/good%20first%20issue), ask in [Discussions](https://github.com/linjiejim/turnery/discussions), and read [`CONTRIBUTING.md`](CONTRIBUTING.md) to have it running in ten minutes. Corrections to course content need a source.

## License

Code: MIT ([`LICENSE`](LICENSE)). Course text and documentation: CC BY 4.0 ([`LICENSE-content`](LICENSE-content)). Third-party components: [`THIRD_PARTY.md`](THIRD_PARTY.md).
