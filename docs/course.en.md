# The course

[简体中文](course.md) · English

[turnery.linjiejim.com](https://turnery.linjiejim.com/en) is a course on mechanical CAD and product design that teaches the ideas rather than one program, built on the same kernel and feature-tree file as the desktop app. This page lists what is in each part. The whole course, lessons, cards and teardowns included, is in English and Chinese.

It does not walk you through a particular program. Where to click and what the menu is called differ in every package and change every few versions; how an object gets built does not. The course wants you to see three things:

- **How a part comes about:** which sketch first, extrude or revolve, why the fillet goes before the shell. Each step turns the view to where it matters and plays the change.
- **What a parameter does:** pause and change this step's parameters, and the part follows at once. Push one too far and you see how it breaks, and why.
- **How to hand the idea to an agent:** every lesson ends with an idea card: the order to build in, what to tell the agent, and what to check in what comes back.

| Part | What is in it |
| --- | --- |
| Learn `/learn` | One main line in four stages (space and drawings, parametric parts, assemblies and drawings, design for manufacturing) and two electives (curves and surfaces, product design). A table of contents on the left runs stage → chapter → lesson; ⌘K searches lessons, teardowns, commands and terms, including what each CAD package calls a command. The landing page has five lessons to start with, then a card per chapter: a drawing and one sentence, with the chapter's words drifting up when you point at it. Starting points for four kinds of reader are on the site's home page. The syllabus has 7 tracks and 122 entries, each with a lesson, a teardown or a card, and their numbers do not change; of the projects, only the ones that open are listed. |
| Lessons `/learn/lesson/:id` | 66. Modeling and drawings: coordinates and views, datum planes, orthographic views, sections, solids, surfaces and meshes, dimensioning, tolerances and fits, GD&T, sketch constraints, design intent, revolve, Booleans and multiple bodies, patterns, fillets, sweep and loft, the feature tree, direct modeling. Assemblies: degrees of freedom and mates, interference checks, common mechanisms, skeleton and master models. Manufacturing: processes and cost, 3D printing (overhangs and orientation; walls and clearances), CNC (tool access and setups; proportions, tolerances and cost), sheet metal, draft for molding, undercuts and side actions, snap fits. Surfaces: NURBS curves, curvature continuity, matching surfaces, zebra stripes and curvature analysis, patch layout, SubD, splitting a styled part. Product design: form, ergonomics, CMF, perspective and product lighting, gaps and flush, stiffness, sealing, living hinges, laying out electronics, design for disassembly. |
| Cards `/learn/card/:code` | 30, for topics that need no 3D: file formats, units and materials, holes and threads, rebuild errors, configurations, external references; sheets and title blocks, choosing views, assembly drawings and parts lists, GB/T against ISO and ASME, surface roughness, flat patterns and DXF; and the design process, user research, design briefs, prototypes, safety certification, packaging. Every card lists its sources. |
| Teardowns `/learn/teardown/:id` | 9 parts and 3 assemblies. A part is rebuilt from its feature tree step by step, with the faces a step creates in blue and the faces it changes in orange; combinations in the parameter sandbox that fail are not hidden, and say why they fail. An assembly goes together one part at a time. |
| Command atlas `/learn/atlas` | 18 modeling commands under the names 8 CAD packages give them. |
| Glossary `/learn/glossary` | The command table and 28 concept cards. |
| Workbench `/studio` | Build parametric parts by hand in the browser: sketches and features as forms, rebuilt as you type. OpenCascade computes the geometry in the browser; roll back, change parameters, export STEP, STL, 3MF and build123d Python. To have an agent build it, use the desktop app. |
| Practices `/studio?practice=<id>` | 18. Thirteen hang off the last step of their lesson; the other five are the five steps of project P3, the top shell of a handheld appliance, each starting from the reference answer of the step before. The requirements are a check list that ticks as the model changes. |

## Lessons that play

Lessons and teardowns share one play bar:

- One idea per step. The view turns to where it matters and the change plays out; each segment of the bar has a short label, so the bar reads as the outline of the lesson (for a teardown, the modeling order).
- Both languages have voice-over, with subtitles above the bar that follow it sentence by sentence; muted or paused, the bar shows the whole paragraph.
- Pause and you can change this step's parameters. Push one too far and you see how it breaks, and why.
- Each ends with an idea card: the order to build in, what to tell the agent, and what to check in what comes back.

Writing a lesson or a teardown: [`docs/dev/lesson-authoring.en.md`](dev/lesson-authoring.en.md) and [`docs/dev/models.en.md`](dev/models.en.md).

## Technical choices on the website

- **Teardown geometry is baked offline.** Measured: replicad (OpenCascade compiled to WebAssembly) is about 4.8 MB compressed (brotli), memory grows to about 1 GB, and about 30% of random parameter combinations fail (the measuring scripts in [`spikes/replicad-kernel/`](../spikes/replicad-kernel)). So teardown models are written once in build123d and every feature and every sandbox combination is computed offline; the page downloads only the GLB you are looking at.
- **Only the workbench runs the kernel in the browser.** It runs in a Web Worker and loads only on `/studio`. In mainland China, Hong Kong, Macau and Taiwan it comes from npmmirror first and is checked against the hash of the bundled copy (`docs/deploy.md`). The site has no backend: it is a static site on GitHub Pages.
- **Explanatory geometry in lessons is procedural.** Extrude, revolve and fillet demos are generated with three.js and follow a dragged parameter at once; the sketch-constraint lesson uses FreeCAD's solver planegcs (WebAssembly).
- **The design system** is based on [jim-uiux](https://design.linjiejim.com), with an "engineering blue" accent, in light and dark.

