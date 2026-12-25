# Changelog

English · [简体中文](CHANGELOG.zh-CN.md)

What changed in each version of Turnery, the desktop app. The first time you open Turnery after an update, “See what’s new” shows the same notes.

## 0.30.0 · 2026-12-25

### New

- **Start by talking.** The chat is at the top of the start page, so you don’t need a project first. Talk an idea through, or just say what to make and how big; when the agent begins, it names, makes and opens the project itself, and the same conversation goes on in the right panel. Works with Codex, OpenCode and the built-in assistant.
- **Temporary projects.** A new project you didn’t say where to put is temporary: listed apart on the start page, and never deleted by itself. Click “Temporary” beside its name to keep it, move it to a folder or a shared space, or put it in the Trash. Its conversations and version history go along.
- Agents can list every project on this computer and in your shared spaces, so “go on with that seedling rack” works from the start page. A new project also keeps what was settled (what it is for, dimensions, how it is made), and any agent that opens it later can read it.

### Improved

- Turnery opens on the start page and no longer loads the last project by itself. That project is the first one under Recent.
- “New project” moved into the ⋯ menu at the top right of the start page.
- “Restart to update” now says what happens next before the window closes.

### Fixed

- **“Restart to update” no longer gets stuck.** From the start page the window closed but Turnery didn’t quit, so the update never went in. ⌘Q had the same problem.
- **Opening Turnery while an update is being installed no longer means downloading it again.** It used to call the install off. Now Turnery steps aside and opens by itself on the new version.
- Moving a project into a shared space, or renaming it there, no longer loses its conversations.
- When the project changes in the middle of a conversation, Codex goes on in the same session and no longer starts over.

## 0.29.0 · 2026-12-25

### New

- **You can tell your projects apart on the start page.** Pick on the left where to look: opened lately, this computer, or one of the shared spaces. The projects there are listed on the right by picture and name, and you can search for one.
- **Adding a shared space shows how far it has got, and can be cancelled.** It says how much has been downloaded and carries on when you close the window. If the connection drops it says how far it got; click Try again, and nothing half-finished is left behind.
- When the repository you add isn’t a shared space, Turnery first tells you which projects it would become and which files stay behind, and you decide.
- Website: every chapter on the learning page is a card, with a picture and one sentence on what it teaches.

### Improved

- In the Shared spaces window each space takes one line; renaming and removing a project moved to the menu of its card on the start page.
- A project of this computer you don’t want on the start page can be taken off the list: its folder stays, and opening it brings it back.

### Fixed

- **Adding a large shared space no longer looks frozen.** With a space of 26 MB and 1,800 files, writing it to this computer after the download took two minutes; now it takes about 5 seconds.
- Refreshing a shared space only downloads what is new. A computer that had never pushed anything to the space used to download all of it again on every refresh.
- Only checking a model no longer rewrites its file. The file used to be laid out anew, so models kept in git showed as changed.

## 0.28.0 · 2026-12-24

### New

- **Measuring takes fewer clicks.** Click a flat face to get its overall length and width, rounded corners included, with two dimension lines drawn beside the model; click a cylinder to get its length along the axis. Near a corner, the middle of a long edge or the center of a circle the pointer snaps to it, so two clicks give the distance between two points, with the difference along X, Y and Z. Agents can measure this way too.
- Website: you can now talk to an agent in the web workbench, with your own model account; messages go straight from the browser to the model provider.
- Website: every lesson in the course has a drawing, so a chapter shows at a glance what it covers.

### Improved

- Pictures from the web in an answer show as links and open only when you click them.

### Fixed

- **Parts that are only faces, with no closed solid, no longer pass as “not touching”.** Surface models and STEP files converted from meshes are often like this: a block could go right through a shell and the check still got a tick. Now it says that it can’t be measured and which part is the reason, and the status bar counts such checks.
- Models reached through an OpenAI-style interface now see the pictures an agent takes of the model. They used to be sent as one long run of text, which the model couldn’t see and you paid for as text.
- When a message can’t be sent, the conversation says why instead of spinning forever.

## 0.27.2 · 2026-12-17

### Fixed

- **Codex answers right away in the chat window.** Opened from the Finder, Turnery started Codex without the proxy your terminal uses, so on a network that needs one, every new conversation waited about two minutes for its first word, and the answer began with “Warning: Falling back from WebSockets…”. Codex now gets the proxy from your login shell, or else the system proxy along with the addresses that bypass it; the same first message is answered in about 5 seconds.
- Warnings and other notes from the agent (a compacted conversation, a changed model) show as a small line in the answer instead of as part of what it says.

## 0.27.1 · 2026-12-17

### New

- **See how far an update has downloaded.** Once you check for updates from the menu and the download starts, the top right shows the percentage, and the “Turnery needs an update” window has a progress bar. Every update from this version on does this.

### Improved

- **Cleaner assembly steps.** A step with no way in that misses every part already in place no longer gets a red mark and red text; the part still comes in the way that runs into the least. A step’s card no longer repeats the part’s name and design notes, and while a card is open, pointing at a step no longer pops up a second card saying the same.
- **Files in the left panel no longer show feature and part counts.** A file says something only when it can’t be read or has open notes; folders keep their numbers.
- Moving with the keyboard, the focus ring is drawn inside a button instead of over its neighbours or cut off; a button or tab you clicked no longer keeps a blue ring.
- Plainer wording: no more internal names such as the modeling kernel, step ids, version commit ids or process ids, and repeated hints are gone. Annotations are called notes everywhere, and shared spaces always say sync. “Used in” under a parameter lists a few steps, and shared parameters carry a “Shared” tag.
- The welcome page and the chat panel no longer repeat “Connect an agent” and “Set up a model”; with no agent at work, the status bar no longer says so. Checks that don’t pass are red everywhere.

### Fixed

- **Your GitHub sign-in is remembered.** Turnery used to forget it every time it quit; the sign-in and the model keys saved in the window are now encrypted in the keychain. A key saved in the window from now on can’t be read from the command line: `turnery ask` tells you to set the environment variable, or to save a copy with `turnery model key`.

## 0.27.0 · 2026-12-16

### New

- **Two people changing one part rarely conflict now.** Parts, assemblies and parameter files are merged parameter by parameter, step by step and requirement by requirement; you’re only asked when both sides changed the same thing. The merge is rebuilt first, and comes back to you, saying where, when a step fails or a requirement stops passing. In a conflict, choose each value from either side, or hand the file to the agent in the chat to merge.
- **Notes say who wrote them.** In a shared space a note records its author, and notes written on two machines at once never get the same number. An agent reads a teammate’s note as a request to change the model, not as an instruction to it.
- **A space’s component library.** Each shared space has a library of its own, grouped by space in “From the library…”. A component saved there goes out to everyone at once, teammates’ come in by themselves, and newer versions are flagged as usual.
- **Rename and remove a space’s projects, or upload several at once.** When a teammate renames one, your folder follows, with what you haven’t synced kept.
- **Agents can use shared spaces**: list the spaces and projects, open a project, bring teammates’ changes in. They can’t push: a card in the window asks you, and nothing goes out until you click Sync.

### Improved

- When a space’s files need a newer Turnery than yours, changes only come in, none go out, and you’re asked to update.
- Signing in to GitHub says when it can’t get through and keeps trying.

## 0.26.0 · 2026-12-16

### New

- **Shared spaces.** Sign in with GitHub and add a repository that has Turnery Spaces installed as a space: each folder in it is a project. A project from a space shows where it stands at the top of the left panel. Sync brings in your teammates’ changes, then sends yours. When both sides changed the same file, choose one side or keep both. Teammates’ changes come in by themselves when nothing changed here. File → Upload to a shared space… puts a project of yours into a space.
- Choose the folder a space goes in (Add to…). A copy of a space already on disk is taken as it is, without downloading it again.
- .md documents in a project sync too. Add scripts or other files under “Files it syncs…” in the space’s menu, the same for everyone in the space. Projects your teammates make in the space show up here.

### Improved

- A part added to an assembly is placed beside the parts already there, not at the origin.

### Fixed

- The left panel no longer lists folders without models, and part and feature counts show just the number.

## 0.25.0 · 2026-12-14

### New

- **Open a part from an assembly preview.** Double-click a part with its own Turnery file to open it on its own. Turnery stops building the assembly and builds the selected part first.

### Fixed

- After you switch to another part, a pending library update check no longer restarts a cancelled assembly build.

## 0.24.0 · 2026-12-14

### New

- Change the appearance, accent color and language from the status bar. Hover over an icon in the right sidebar to see what it does.

### Improved

- **Open assemblies faster.** Rotate and zoom the preview of a built-in template while it loads. Once the exact geometry is ready, you can select faces and take measurements.
- Turnery builds parts in parallel based on the resources available on your Mac. Parts with repeated holes or blades also build faster at the same precision.
- After you edit a part, Turnery reuses unaffected results to shorten the wait for the assembly to rebuild.

### Fixed

- Nearby surfaces and closely spaced edges flicker less when you zoom out of a complex assembly.
- The template library and help dialogs use the available width and keep their layout steady when you filter or switch options.
- Turnery refreshes the list of available Codex models when you start the app or check Codex again.

## 0.23.0 · 2026-12-14

### Heads-up

- **Sharing files with earlier versions.** Adding part information to a part, assembly or component saves the file in format 3. Anyone opening it needs Turnery 0.23.0 or later. Existing projects still open without a project manifest.
- **Restoring a project.** Turnery saves your current work first. Files added since the chosen version stay in place. If a file fails to restore, others may already have changed. Check the files listed in the message and use the version saved before the restore to go back. Files over 50 MB are excluded from history.

### New

- **Local version history.** Save a milestone with a note or let Turnery save after a pause or an agent’s turn. Open Activity to preview an earlier version, compare changes and restore the project or just one file.
- **Project and part information.** Give a project a name and choose which assembly opens first. Add part numbers, materials and suppliers to parts or individual components and see them in the bill of materials.
- **A component library on your Mac.** Save a part with its dependencies, search by name or tag and add a copy to another assembly. Review differences before updating a copy from the library.
- **Two new model kits.** Explore the Tesla Roadster 2 concept with removable wheels and glazing, or the Renault FT with tracks that print in one piece.

### Improved

- **Organize large assemblies.** Expand folders in the sidebar, move several files together or archive them. Turnery updates the references when you move files.
- **Measure in an assembly.** See the size of selected parts in the status bar. Hover to preview a measurement or select a dimension to keep it visible.
- The TF-18 cutaway has two independently turning shafts. The Falcon 9 display comes with a removable SLC-40 launch stand.

### Fixed

- Long tooltips, option lists and confirmation dialogs fit narrow windows. You can reach the last option with End and close a picker with Escape while keeping focus in the dialog.

## 0.22.0 · 2026-12-08

### Heads-up

- **File format version 2.** Parts and assemblies that use the printer-fit check below can't be opened by 0.21 or earlier: those versions ask you to update to 0.22.0 first and leave the file as it is.

### New

- **Templates in categories.** “See all” has a tab for each: Storage, Home, Workshop, Plants, Mechanisms and Model kits, with the featured ones at the top of “All”. The welcome page's row now shows the featured ones: the TF-18 cutaway turbofan, the grid storage bin, the horseshoe toy railway and the phone stand.
- **33 more templates, 49 in all.** Useful ones such as a Gridfinity-compatible baseplate, SKÅDIS-compatible pegboard clips and holders, a Raspberry Pi–compatible board case, a cable drag chain, a battery holder and a self-watering planter; fun ones such as a planetary gear set, a four-digit cryptex, a dice tower and a twisted vase; and model kits that come apart piece by piece: the TF-18 turbofan, Falcon 9, a grand piano, a road bike and more. Each comes with checks for its dimensions and for printing.
- **Check that a part fits the printer.** Give the `bed` printing check the printer's range, e.g. `fits: [256, 256, 256]`, and each part is measured as it prints, across the bed and in height; if one doesn't fit, it says which and how big, and a part that fits turned 90° counts as fitting.
- **See your model on a machine without a desktop.** On a Linux server, in CI, in a container or on a Mac nobody is logged in to, `turnery look` and PNG export draw in the background with the Chrome or Chromium installed on the machine.

### Improved

- **Memory no longer keeps growing as you change parameters.** Changing the sensor enclosure's width 50 times in a row now leaves the kernel at about 120 MB instead of over 1 GB.
- While a change rebuilds, the card says “Rebuilding” and which step it's on; changes that finish within 0.4 s no longer show a card.
- Website: changing parameters in a row no longer queues up in the workbench, and “Open in desktop app” at the top right downloads a package that opens in Turnery with a double-click.

### Fixed

- **Draft is more accurate.** Cylindrical faces can be drafted; a 3° draft on a rounded rectangle now makes the rounded faces 3° too (it was 4.24°); and when a face can't be drafted, it says which of the selected faces.
- **Measuring near curved faces is more accurate.** `min_wall` finds a thin wall next to a small hole, the gap around a pin sitting off-center in a hole is measured, and whether a picked edge is tangent no longer depends on the size of the round.

## 0.21.1 · 2026-12-05

### New

- **Ten more templates.** A grid storage bin (Gridfinity-compatible), a spur gear pair, a phone stand, a fan guard, a barbed hose reducer, a 608 bearing block, a pegboard hook, a 2020 extrusion corner bracket, a snap-lid box and a name tag / key fob. “See all” on the welcome page says what each one is; open one and change its parameters. Each comes with checks for its dimensions and for printing, and says which way up it prints without supports.

## 0.21.0 · 2026-12-05

### New

- **Start from a template.** The welcome page has a row of templates: a sensor enclosure, a desk-edge cable clip, a windowsill hydroponic planter, a potentiometer knob, an L-shaped shelf bracket and a screw-top jar. Click one to copy it into a new project, then change its parameters or have your agent take it from there; “See all” says what each one is. Agents can list and open templates with the `template` tool.
- **`.turnery` packages.** “Export package” in the export menu puts a part or assembly and every file it uses (parts, shared parameters, STEP models) into one file. Whoever gets it double-clicks it and has a new project. The whole package is checked before anything is written, and nothing is if any of it fails.
- **OpenCode in the chat.** Choose OpenCode under “Who answers” to use the `opencode` installed on your Mac, with its model, reasoning effort and mode (build / plan only); it asks you before it edits files, runs commands or fetches pages.
- **Show your agent a reference picture.** Drag a photo, sketch or screenshot into the chat, paste it, or pick it with the picture button: up to 6 per message, large ones scaled down.
- **Keep talking while the agent works.** Codex and OpenCode read what you add right away, the built-in assistant at its next step; anything it didn't get to goes out when the turn ends. After Stop, what wasn't sent goes back into the message box.
- Website: a new templates page, where you can open a template in the browser, change its parameters and download its package; the workbench imports and exports packages.

### Improved

- **Threads export hundreds of times smaller.** A jar neck's thread that came out as a 400 MB STL is now under 1 MB, and it rebuilds more than twice as fast.
- **Files have a format version.** When a later version saves a file that uses something new, this one refuses to open it and says which version to update to, instead of quietly dropping the new parts when it saves.
- When a problem that can damage files is found, older versions can be asked to update before they're used again: an update window comes up and agents' tools pause until then.

## 0.20.1 · 2026-12-05

### New

- **Send open notes right from chat.** When the current part or assembly has unresolved notes, they appear in a strip above the message box: click it to jump to the Notes tab, or click Send to ask the agent to work through them.

### Fixed

- Long text in the message box or note fields now scrolls inside the box instead of pushing the window layout out of shape.
- Notes left on another part or assembly in the project are now surfaced to the agent on its next call (and when it reads notes), so they no longer go unseen while it works on a different file.
- “Look at model” now frames only the parts that are shown; hidden parts no longer push the camera back and leave visible parts small in a corner.
- Parts that only use a shared parameter file now list their shared parameters when the agent opens or edits them, instead of reporting no parameters.

## 0.20.0 · 2026-12-05

### New

- **Engineering drawings for assemblies, page by page.** The first page has the overall views and the overall size; after it comes one page per part file, with that part's own dimensions and how many the assembly uses. A page is drawn when you turn to it, the sheet shows how far it has got, and Print / Save as PDF puts every page on a sheet of its own.
- **Pick Codex's model, reasoning and permissions before you say anything.** They sit in one row under the message box, and the choices Codex offered last time are there as soon as the app opens.
- **How long each answer took** shows after its tokens (“1m 23s”) and stays with the conversation.
- **The command line works the way MCP does.** `turnery call` starts the app when it needs to, calls that return pictures save them as PNG files, parameters can come from a file (`@file`), stdin or `key=value`, and `turnery setup --link` puts `turnery` on your PATH.

### Improved

- **The left panel's top row:** the name right after the window buttons (at the very left in full screen), Open and Hide left panel at the right end. New part is on ⌘N and the File menu.
- **Drawings stay readable.** Dimensions no longer cross or sit on top of each other; any that don't fit are left out and counted on the sheet. A 125-part assembly's drawing comes up about twice as fast.

### Fixed

- **Zooming on big models.** Home and the exploded view framed a model several meters long and then jumped back in, and the wheel couldn't zoom out past 6 m. Zoom and clipping now follow the model's size, and the ground grid grows with it.
- Print on the drawing sheet did nothing in the desktop app.
- Send and Stop no longer touch the message box's border.
- English text uses American spelling throughout.

## 0.19.0 · 2026-12-03

### New

- **The agent can look at an exploded assembly.** “Look at model” takes an explode amount (0–1), so the agent sees the parts pulled apart without exporting a file.
- **Pick the way a part comes out.** When its mates point the wrong way, a component can name its exploded direction (+X … −Z).
- Website: every lesson and teardown in the course now has English voice-over too, with subtitles that follow it.

### Fixed

- **Exploded views pull parts apart the way they go together.** Each part moves out along its mates (pots lift out of their holes, a lid lifts off its box) instead of flying away from the middle, and a part that sits on another goes further. The window, exported pictures and “Look at model” show the same exploded view.

## 0.18.0 · 2026-12-03

### New

- **See pictures large.** Click a picture from “Look at model” to enlarge it, and page through every picture in the conversation with the buttons or ←/→. Esc closes it.
- **Files in answers are clickable.** A file on this Mac that the agent mentions (a link, or a path written out) is selected in Finder when you click it; if it has moved, the folder it was in opens. It's only selected, never opened for you.

### Improved

- **A tighter conversation.** Each tool call takes one line: an icon, its name and the first line of the result, green when it worked, a red cross when it failed and grey while it runs. Hover the icon for the command's name; click the line for the full result and the arguments. Thinking that comes in several pieces in a row shows as one, and the reply text is a size smaller.
- The token count under each answer is shorter (“2.5M in · 20k out”), with the cached share and exact counts in its tooltip; tokens Codex wrote to its cache now count as input too.

### Fixed

- When a part or assembly opens, the loading card above the view no longer overflows in a narrow window, and the time is set apart from the step it's on.

## 0.17.0 · 2026-12-02

### New

- **Open in your slicer.** File → “Open 3MF in …” (also at the bottom of the export menu in the title bar) exports the part as 3MF and opens it in the slicer you have: Bambu Studio, OrcaSlicer, PrusaSlicer, UltiMaker Cura, Creality Print, Anycubic Slicer Next, QIDI Studio or ElegooSlicer. With more than one installed, pick the default under File → Default slicer. An agent does the same when you ask it to print, and so does `turnery export --open`.

### Improved

- Exports go into an `exports/` folder in the project (next to the part when it isn't in a project), so they no longer mix with your part files, and the parts list leaves that folder out. The export dialog starts there.

### Fixed

- Exporting STL from a part with several bodies shows the .zip it actually wrote in Finder, not a .stl that isn't there.

## 0.16.0 · 2026-12-02

### New

- **Seam review.** For split parts and assemblies, an agent can now see how two parts meet: a flat joint, a lip, a pin in a hole, a spigot or a slope. It measures the clearances and the room above a lip, and reports interference and zero-clearance fits that would print but not go together. A `seam` check keeps those requirements in the part and measures them again on every rebuild. The guide for agents puts 3D printing first: a flat joint with screws or glue is fine, and fits get 0.15–0.25 mm a side.
- **An inner lip in one step.** Splitting a box or an enclosure can give the lid an inner lip: a continuous ring that drops inside the base's opening, round the corner screw posts, with a lead-in at its end. A 40° slope joins it to the lid's wall, so the lid stays one piece and prints upside down without supports. Screw holes are left open, every compartment gets its own ring, and the lip exports to build123d as well.

### Improved

- Website: in lessons and teardowns the right-hand panel runs the full height of the page, and turning the view no longer pauses playback; changing a parameter still does. The Learn section drops its top bar; the workbench and the desktop app's page are in its sidebar.
- Drawers and dialogs slide and fade more smoothly (they fade when the system asks for reduced motion), and closing one returns the focus to where it was.

### Fixed

- The overhang check no longer says a 90° countersink, or a 45° chamfer at a rounded corner, needs support: it measures the surface itself, not the flat triangles drawn across a cone.
- A mate onto a cone (a countersunk screw head into its countersink) works; it used to say a cone face was neither flat, cylindrical nor conical. Selecting faces by `radius` finds cones too (by their wide end).
- The home button puts the centre of rotation back in the middle of the model and fits it to the view.

## 0.15.0 · 2026-12-01

### New

- **Signed and notarized.** Turnery now carries a Developer ID signature and Apple’s notarization: a downloaded copy opens after macOS’s usual “downloaded from the internet” prompt, with no trip to System Settings and no `xattr`.
- **Smaller updates.** From this version on, an update downloads only what changed when it can (usually a few MB instead of about 125 MB), picks up an interrupted download where it stopped, and installs only an app signed the same way. This update itself still downloads in full.
- **Learn modeling online.** Help → Learn modeling online opens the course on the website, in the window’s language.
- Website: the course is now a Learn section, with a table of contents on the left, search (⌘K), one main path and two electives. Old links redirect.
- Website: all 57 interactive lessons and 12 teardowns play step by step, with Chinese voice-over and subtitles. Pause to change a step’s parameters and see how it breaks; each one ends with an idea card instead of a quiz. New lesson 1.1.5, “Design intent”.
- Website: optional sign-in keeps your learning progress in sync across devices.

### Improved

- Website: moved to GitHub Pages. In mainland China, Hong Kong, Macau and Taiwan the workbench downloads the modeling kernel from a nearby mirror, checked against the bundled copy, so it loads in seconds.

### Fixed

- The menus switch language together with the window.

## 0.14.1 · 2026-11-25

### Fixed

- Turnery’s cache no longer grows without limit. Folders that older versions left behind are cleared once they haven’t been used for two weeks, and the cache of assemblies’ parts stays under 1 GB.

## 0.14.0 · 2026-11-25

### Heads-up

- Turnery keeps the steps it builds for your parts on this Mac (up to 1 GB, in `~/.turnery/cache/steps`), so they open quickly next time. Deleting the folder is safe: the parts are just built again.

### New

- **Cancel loading.** The loading card has “Cancel loading”, and opening another part while one is still loading stops that load at once. Parts an agent opens, and edits being applied, are never cancelled.
- **Codex in the chat.** The chat can be answered by Codex installed on this Mac and signed in with your own account. It models through Turnery, and its answers, tool calls and permission requests show in the chat. The chat is now the first tab of the right panel.
- **What’s new after an update.** After an update, Turnery says “Updated to x · See what’s new”, which opens the notes for that version.
- Website: an industrial design track: a product design topic, 35 new interactive lessons, 7 cards, 3 teardowns and a five-step project, P3.

### Improved

- **Big parts open much faster.** A part you have opened before opens again in about a second, and changing a late feature rebuilds from that step only. Opening a part for the first time is 2–4 times faster.
- Website: pages respond at once. A bar at the top shows while a page loads, a page starts downloading when you point at its link, and the first visit downloads half as much.
- Website: when a new version of the site is out, an open page offers to refresh.

### Fixed

- Spline points in a sketch make a smooth curve through every point, instead of twisting into an S between them.
- An arc of more than 90° that ends on a revolve’s axis is no longer refused as crossing the axis.
- A hollow ball (a part with a round cavity) exports to STEP as a complete solid.
- Exported 3MF files share the vertices where faces meet, so slicers no longer report open edges.
- An STL zip with Chinese file names opens with macOS’s own unzip.

## 0.13.0 · 2026-11-23

### Heads-up

- The website’s workbench no longer has chat modeling or shared links. To have AI model with you, use the desktop app.

### New

- **Build features by hand.** The “+” at the end of the timeline opens a form that builds the step as you fill it in, and one undo takes the whole form back. The steps panel has “Edit”, “Move up a step” and “Move down a step”, and the parameters panel has “+ New parameter”.

### Improved

- The website’s workbench runs the desktop app’s engine: projects, assemblies, STEP, shared parameters, standard parts and 3MF work there too.

### Fixed

- A cut that removes the whole solid, or a revolve around the wrong axis, is an error in that step only; the rest of the part still shows.
- A parameter named like an expression function (such as floor) or the constant pi is refused right away, with the reason, instead of failing later in an expression with an unclear error.

## 0.12.0 · 2026-11-20

### New

- **Chinese and English.** The interface, the website and the docs come in both languages. The desktop app follows the system language, or the language menu in the title bar.
- What the agent reads (the guide, tool descriptions and kernel messages) is in English too.
- **Replay the modeling.** ‹ ▶ › at the bottom left of the feature timeline step through the features one by one, or play them from the first.
- Website: lessons, cards and teardown narration in English.

### Improved

- The workbench’s chat is simpler.
- The interface font is IBM Plex; Chinese in titles and buttons uses Plex Sans SC.
- Website: the learning page starts with where to begin, then splits by topic.
- Website: the workbench points to the desktop app at the top.

---

Older versions (Turnery 0.6.1–0.11.1, Arbor 0.2.0–0.5.0): see [GitHub Releases](https://github.com/linjiejim/turnery/releases).
