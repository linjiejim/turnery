# How Turnery works

[简体中文](how-it-works.md) · English

This page says why Turnery is built this way, how it fits together, which tools the agent has, and how it differs from similar projects. The short version is the [README](../README.md). Every tool's parameters, the CLI, packaging and releases: [`desktop/README.md`](../desktop/README.md).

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

![The Turnery window: with the walls changed to 3 mm, the check list flags "2 mm walls"](media/window-check-en.png)

### When words are not enough, point

Click a face and write "make the USB-C opening 1 mm wider". The agent's next call sees the note with the face, the feature it came from and a selector that picks exactly that face. The other way round, when the agent is not sure which face you mean, it asks you to click it.

![Leaving the agent a note on the front wall](media/window-note-en.png)

## Structure

```
Claude Code / Codex ──MCP (stdio)──► turnery mcp ──HTTP 127.0.0.1──► Turnery app: engine ◄──IPC──► window
                     turnery CLI ───────────────────┘                  │ OpenCascade (WASM) in a worker thread
                                                                      ▼
                                              your project folder: part.turnery.json, part.notes.json
```

- A folder is a project. Parts are `*.turnery.json`, assemblies are `*.turnery-asm.json`, shared parameters are `*.params.json`, and the notes you leave in the window are `*.notes.json`; the project root can hold a `turnery-project.json` with the project name and its main assembly, and parts and assemblies can carry a part number, material and supplier (`info`). To hand a model to someone, pack it as a `.turnery` package: the model and the files it uses, without the notes. A file that uses something only a newer version has says which version it needs, and an older one neither opens nor changes it ([`docs/dev/file-format.en.md`](dev/file-format.en.md)).
- Edits can come from the agent, from you in the window, or from a text editor or git. All of them land in one history with undo. When you change something, the agent's next result starts with what you changed, so it does not put your edit back. In the desktop app the project also keeps saved versions (when an agent's turn ends, when you stop for about 30 seconds, or when you save one), and any of them can be looked at or restored.
- The same engine runs without a window: `turnery check part.turnery.json --no-app` works in CI, and on machines with no desktop (servers, CI) `look` is drawn by the machine's Chrome or Chromium in the background.

## Design choices

- **Tools with schemas, not generated code.** The agent can only change the tree through validated tool calls; Turnery runs no code the model wrote. A failed feature comes back with the reason and a suggested fix, so the agent repairs that step and does not stack a workaround on top.
- **Selectors by meaning.** Faces and edges are picked by description (`{ normal: "+Z", extreme: "+Z" }`, "the edges of the top face, outer loop only") and resolved again on every rebuild. There are no face IDs to go stale when an earlier feature changes; a selector that resolves to the wrong count is an error that lists the candidates.
- **The agent can look and measure.** `look` renders views, sections and close-ups with a scale. `measure` returns distances from the kernel.
- **Requirements are stored and re-checked.** `check` turns "80×50×28, 2 mm walls, four M3 holes" into items the kernel measures after every change. They live in the part file, so they are still there a month later.
- **Two-way with you.** A note you leave on a face carries that face, the feature it came from and a selector verified to pick exactly it. When the agent is unsure, `request_pick` asks you to click.
- **Your agent, your subscription.** With Claude Code or Codex connected, Turnery calls no model and needs no API key; the window’s chat can also be handed to Codex or OpenCode on your computer. The built-in assistant uses a model and key you choose; the key is kept in `~/.turnery/providers.json`, outside the project folder.

## The tools

| Group | Tools |
| --- | --- |
| Parts and assemblies | `open_project` `open_part` `list_parts` `move_file` `get_state` `share_params` `set_info` (part number, material, supplier) `guide` · `template` (start from a ready-made template) · `open_package` (open a `.turnery` package) |
| Modeling | `set_params` `sketch` `extrude` `revolve` `sweep` `loft` `fillet` `chamfer` `shell` `draft` `hole` `thread` `rib` `split` `mirror` `linear_pattern` `circular_pattern` |
| Bought-in and standard parts | `import` (STEP files as reference bodies) · `component` (parts, sub-assemblies, STEP files, ISO screws, nuts, washers and heat-set inserts, placed with mates) |
| Editing the tree | `edit_feature` `delete_feature` `move_feature` `set_tree` `undo` `redo` |
| Seeing | `look` (views, sections, close-ups, with a scale) · `inspect` · `measure` · `set_appearance` (color and finish) |
| Checking and delivering | `check` · `export` (STEP, STL, 3MF, GLB with the explode and assembly steps, build123d Python, JSON, bill of materials, PNG pictures and SVG line drawings, a `.turnery` package) |
| History (desktop app) | `history` `restore_version` |
| Working with you | `get_notes` `resolve_note` `request_pick` `show` |

The same commands work from a terminal: `turnery check`, `turnery export`, `turnery look`, and `turnery ask "make the walls 3 mm and check again" --part box` to put the built-in assistant to work.

## Turnery and its neighbors

Giving a coding agent CAD skills is a busy field, and several projects do parts of it well. As of November 2026:

| If you want | Look at | How Turnery differs |
| --- | --- | --- |
| The agent to write CAD code you keep as source | [text-to-cad](https://github.com/earthtojake/text-to-cad), [agentcad](https://github.com/jdilla1277/agentcad), [torno](https://github.com/luisg0nc/torno) (build123d), [CADAM](https://github.com/Adam-CAD/CADAM) (OpenSCAD) | The model is a feature tree you can read and edit without reading code. Turnery exports build123d when you want the script. |
| A full open-source CAD application with an agent interface | [SolidCraft](https://github.com/tangency-labs/solidcraft), [Chili3D](https://github.com/xiangechen/chili3d), [Zoo Design Studio](https://github.com/KittyCAD/modeling-app) | Turnery is not a general CAD program. It is narrower: the agent builds, the kernel checks, you steer. Faces are selected by meaning, and your requirements stay in the file as checks. |
| An agent inside the CAD package you already use | [freecad-mcp](https://github.com/neka-nat/freecad-mcp), Autodesk's Fusion MCP, Onshape's FeatureScript MCP | No CAD package needed. The file is plain JSON in your repository. |

What we have not found elsewhere in one tool: semantic selectors, a persistent requirement check list, notes pinned to faces, and the agent asking you to click a face when your words are ambiguous. If another project does this and we missed it, open an issue and we will correct this table.

## Not yet

- **macOS only** (Apple silicon and Intel). Windows and Linux builds are planned.
- **No sketch constraint solver in the modeling tools.** Sketches are written with parameters and expressions.
- **No free-form "code feature"** for shapes the tree cannot express.
- **Mates place parts once, in order.** They are not a constraint system and there is no motion.
- **Faces of an imported STEP can be measured, checked and sketched on**, but not clicked in the window yet.
- **An imported STEP does not become a feature tree**: it stays a reference body or a merged solid.

## The name

A turnery is a turner's workshop, where stock is held on an axis and shaped cut by cut; a turn is also one round of an agent. The mark is a lowercase t pulled out to a thickness, with one beveled cut on top: a sketch extruded into a solid, the first step of parametric modeling.
