# How Turnery works

[简体中文](how-it-works.md) · English

The [README](../README.en.md) says why Turnery is built this way. This page says how it fits together, which tools the agent has, and how it differs from similar projects. Every tool's parameters, the CLI, packaging and releases: [`desktop/README.md`](../desktop/README.md).

## Structure

```
Claude Code / Codex ──MCP (stdio)──► turnery mcp ──HTTP 127.0.0.1──► Turnery app: engine ◄──IPC──► window
                     turnery CLI ───────────────────┘                  │ OpenCascade (WASM) in a worker thread
                                                                      ▼
                                              your project folder: part.turnery.json, part.notes.json
```

- A folder is a project. Parts are `*.turnery.json`, assemblies are `*.turnery-asm.json`, shared parameters are `*.params.json`, and the notes you leave in the window are `*.notes.json`.
- Edits can come from the agent, from you in the window, or from a text editor or git. All of them land in one history with undo. When you change something, the agent's next result starts with what you changed, so it does not put your edit back.
- The same engine runs without a window: `turnery check part.turnery.json --no-app` works in CI.

## Design choices

- **Tools with schemas, not generated code.** The agent can only change the tree through validated tool calls; Turnery runs no code the model wrote. A failed feature comes back with the reason and a suggested fix, so the agent repairs that step and does not stack a workaround on top.
- **Selectors by meaning.** Faces and edges are picked by description (`{ normal: "+Z", extreme: "+Z" }`, "the edges of the top face, outer loop only") and resolved again on every rebuild. There are no face IDs to go stale when an earlier feature changes; a selector that resolves to the wrong count is an error that lists the candidates.
- **The agent can look and measure.** `look` renders views, sections and close-ups with a scale. `measure` returns distances from the kernel.
- **Requirements are stored and re-checked.** `check` turns "80×50×28, 2 mm walls, four M3 holes" into items the kernel measures after every change. They live in the part file, so they are still there a month later.
- **Two-way with you.** A note you leave on a face carries that face, the feature it came from and a selector verified to pick exactly it. When the agent is unsure, `request_pick` asks you to click.
- **Your agent, your subscription.** With Claude Code or Codex connected, Turnery calls no model and needs no API key. The built-in assistant uses a model and key you choose; the key is kept in `~/.turnery/providers.json`, outside the project folder.

## The tools

| Group | Tools |
| --- | --- |
| Parts and assemblies | `open_project` `open_part` `list_parts` `get_state` `share_params` `guide` |
| Modeling | `set_params` `sketch` `extrude` `revolve` `sweep` `loft` `fillet` `chamfer` `shell` `draft` `hole` `thread` `rib` `split` `mirror` `linear_pattern` `circular_pattern` |
| Bought-in and standard parts | `import` (STEP files as reference bodies) · `component` (parts, sub-assemblies, STEP files, ISO screws, nuts, washers and heat-set inserts, placed with mates) |
| Editing the tree | `edit_feature` `delete_feature` `move_feature` `set_tree` `undo` `redo` |
| Seeing | `look` (views, sections, close-ups, with a scale) · `inspect` · `measure` · `set_appearance` (color and finish) |
| Checking and delivering | `check` · `export` (STEP, STL, 3MF, build123d Python, JSON, bill of materials, PNG pictures and SVG line drawings) |
| Working with you | `get_notes` `resolve_note` `request_pick` `show` |

The same commands work from a terminal: `turnery check`, `turnery export`, `turnery look`, and `turnery ask "make the walls 3 mm and check again" --part box` to put the built-in assistant to work.

## Turnery and its neighbours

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

A turnery is a turner's workshop, where stock is held on an axis and shaped cut by cut; a turn is also one round of an agent. The mark is a lowercase t pulled out to a thickness, with one bevelled cut on top: a sketch extruded into a solid, the first step of parametric modeling.
