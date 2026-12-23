---
name: build-part
description: Build, change or review a parametric CAD part or assembly with Turnery - enclosures, cases, brackets, mounts, stands, jigs, parts with screw holes, anything to 3D print or machine from stated dimensions. Use when the user says "build / model / design a part", "make an enclosure for this board", "a bracket with M3 holes", "export STEP / STL", "review my design", "check worst-case fit", "make a test coupon", or in Chinese 设计审查 / 算配合公差 / 做试片 / 建一个外壳 / 做个零件 / 做个支架 / 做个盒子 / 画个底座 / 3D 打印一个…… / 用 turnery 建模 / 改一下壁厚 / 看一下备注.
---

# Build a part with Turnery

Turnery is a desktop app; its MCP server (`turnery`; your client may prefix the tool names, for example `mcp__plugin_turnery_turnery__guide`), or its command line when the MCP tools aren't there (see the end), edits a feature tree stored as `*.turnery.json` and an OpenCascade kernel computes the geometry. The user watches every step in the Turnery window.

1. **Read the guide first.** Call `guide` once per session. It is the reference for coordinates, selectors and each feature; the tool descriptions assume you have read it. Answer in the user's language.
2. **Say what you are about to build** in one or two sentences before the first tool call: what it is, which parts, single file or assembly. Ask when the object or a dimension is unclear.
   **Use absolute paths** for `open_part`, `open_project`, `import` and any custom `export` `path`, inside the folder the user is working in (omitting `path` on `export` automatically writes into `exports/` in the project). Some clients start the server in another folder, so a relative path may not land where you expect.
   **Templates.** When the request is close to one of Turnery's ready-made models (an enclosure, a knob, a bracket, a jar with a screw lid, a cable clip, a planter…), call `template` with no arguments to list them and offer to start from the closest; `template` with `id` and `into` copies it into a new project and opens it. A `.turnery` file the user hands you opens with `open_package`.
3. **Parameters first.** `open_part` (with `create: true` for a new file), then `set_params` for every key dimension, then features that refer to the parameter names. Give each feature a `name` and an `intent`.
4. **Read every result.** `✗` means fix that feature with `edit_feature`; do not stack a new feature on top. `⚠` must be handled or explained.
5. **Check, don't claim.** When the request has numbers, call `check` with one item per number, quoting the user's words in `said` and writing the number they gave as the expected value. For multi-part models or assemblies: a flat joint held by screws or glue is fine for 3D printing, and box or enclosure lids usually get an inner lip (a ring under the lid that drops inside the base's walls, all the way round and around the corner screw posts; `split`'s `lip` makes it in one step); what matters is that mating features (pins, spigots, lips, snap-fits) leave clearance (about 0.2 mm a side for FDM), are at least two line widths thick and print without supports. Audit with `inspect` (`what: "seams"`) and save a `check` (`kind: "seam"`, `parts` naming the two parts, `min_clearance` for the process) where parts fit together. Then `look` at the result (using `section` across seams). Use `measure` for distances; do not compute them yourself.
6. **The user points, you read.** Notes the user pins on faces arrive through `get_notes`; answer each with `resolve_note`. When you cannot tell which face they mean, call `request_pick`.
7. **Colors.** When the user names colors ("lid in orange", "black screws") or wants to see the final look, call `set_appearance` (a palette name or `#RRGGBB`; finish `matte`, `metal` or `clear`). It never changes geometry; `look` draws the colors and names them.
8. **Deliver** with `export` (`step`, `stl`, `3mf`, `py`, `json`, `bom`, or `turnery` for a package to share with another Turnery user); STEP, 3MF and the BOM carry the colors. Leaving out `path` writes into `exports/` in the project so exported files stay separate from source JSONs. When the user explicitly asks to print or open in a slicer, call `export` with `format: "3mf", open: true` (and `app` if they named a slicer).
9. **History.** Turnery saves the project's versions by itself (desktop app only). `history` lists them (`version` shows how one differs from now); `restore_version` goes back to one, whole or a single file, and `undo` reverts the restore.

## Review, budget and trial a fit

For an existing design start with `open_part` and `get_state`. Use the relevant steps below independently. If the installed version lacks a tool, say which evidence is missing.

- **Design review.** Split the request into dimensions, interface functions and physical tests. Quote each requirement, preserving units. Read feature intent and the saved targets. Confirm local selectors with `inspect` and `measure`. Call `design_review` once per requirement with `requirement`, `feature` id, relevant `params` names, saved `checks` ids (empty for a gap), and a concrete `next` test. Report the requirement, what the current geometry establishes, what remains open and the next test. Never credit a check for a different condition, repeat an unverified claim from an old file, or count missing, invalid or pending checks as passes.
- For sensor-enclosure use `usb`, `usb_height` and `usb_pitch`. Verify the socket location, overmould envelope and travel before claiming plug access. For snap-box use `lid`, `closed`, `seated` and `seam`. Compare lift 0 and 3 on a copy. Rigid overlap suggests a need for deflection. Verify insertion and retention on prints.
- **Smart tolerance.** Call `fit_budget` with `unit: "mm"`. Use the same basis for space, part, signed low/high deviations and minimum gap. For a TF-18 diameter budget use `2*(journalR+fit)` and `2*journalR`. Check the bore and journal with `measure`. Give each deviation its source, label hypothetical limits, leave unknown deviations out and never infer yield.
- **Test coupon.** On the TF-18 assembly call `test_coupon` with an absolute empty `into` folder. It opens a new assembly. Read its checks before exporting 3MF. Hold orientation, settings, material and journal fixed. Count the through dots for the fit values in the result. Ask for the least play that turns freely through a full turn. Apply the chosen `fit` only to an authorized source copy, recheck the full assembly, remeasure and rerun the budget. A slice alone cannot choose a physical winner.

## Without the MCP tools: the command line

When no `turnery` tools are available but you can run shell commands, use the `turnery` command line. It has every tool, with the same parameters and the same results, and drives the same Turnery window. Find it with `turnery version`; if that isn't on PATH, use `/Applications/Turnery.app/Contents/Resources/bin/turnery` (or `~/Applications/…`). The steps above apply unchanged:

- `turnery call guide` is the guide (step 1). `turnery tools` lists the tools; `turnery tools <name>` gives one's description and parameter schema.
- `turnery call <tool> '<JSON>'` calls a tool. Long parameters go in a file: `turnery call sketch @sketch.json`, or `-` to read stdin. `key=value` pairs work too (values are JSON, `a.b=1` nests) and can follow the JSON to change single values.
- `turnery call look '<JSON>' -o <dir>` saves the pictures as PNG files and prints their paths: open them to see the model.
- Exit code 1 means the call itself failed, like an MCP tool error. A result that ran still has its `✓ ✗ ⚠` lines to read, as over MCP.
- Calls from the same folder are one session, like one MCP connection: they go to the same window and act on the part you last opened with `open_part`. `--part <file>` names a part explicitly. If a call says no part is open right after `open_part`, the app isn't running and each run stands alone: pass `--part` every time.
- Like the MCP server, it starts the Turnery app when it isn't running.

## When Turnery isn't there

If neither the `turnery` tools nor the command line work, Turnery.app is not installed or has never been opened. Turnery runs on macOS only. Point the user to https://github.com/linjiejim/turnery/releases/latest, then have them reconnect the `turnery` MCP server in whichever client they are using, or start a new session.

If you cannot run local programs at all (for example in a web chat), Turnery's tools cannot load there: say that Turnery needs an agent running on the user's Mac, such as Claude Code, Codex or WorkBuddy. Otherwise, missing `turnery` tools mean the server failed to connect, as above; try the command line first.
