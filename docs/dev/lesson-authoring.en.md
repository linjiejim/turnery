# Writing an interactive lesson

[简体中文](lesson-authoring.md) · English

Every interactive lesson in Turnery is two files in `app/src/content/lessons/`:

| File | What it holds |
| --- | --- |
| `<id>.scene.ts` | The scene controller: extends `LessonScene<S>` (`scene.ts`) and owns the 3D scene and the lesson's state |
| `<id>.tsx` | The lesson definition `LessonDef<S, C>` (`types.ts`): steps, narration, what each step acts out, parameters, things to try, and the idea card |

Lessons are **played**: a 3D view and a play bar. Step by step, the camera turns, the change is acted out, and a sentence or two of narration explains it (spoken in Chinese or English, with subtitles above the play bar). Pause, and you can turn this step's parameters. At the end comes the idea card: how to build it, what to tell an agent, how to check the result. There is no quiz.

Reference implementations: `sketch-to-solid.scene.ts` + `sketch-to-solid.tsx` (the model for a played lesson), `revolve.scene.ts` + `revolve.tsx` (the most concise scene and dragging code).

Once it's written, open `/learn/lesson/<id>` on the dev server to try it (in dev mode, a lesson that isn't registered opens by its file name). To ship it, register it in `lessons/index.ts`. Its `minutes` there (the catalog's 「约 N 分钟」, “About N min”) is rounded from total narration length + half a minute per step for turning parameters + 1 minute for the idea card; `src/tests/unit/voice.test.ts` checks it to within 1 minute. `node scripts/lesson-sheet.mjs <id>` (add `--en`, `--mobile`) shoots every step into one contact sheet, in `app/.cache/lessons/`.

## The controller

- `constructor(v, emit)`: call `super(v, emit, initialState)`, and add your own objects to `this.root` (they are cleaned up automatically on dispose). For the grid, use `v.setGrid(half, step)` (half width, spacing).
- `enter(step)`: bring the scene to the **start** of this step. The learner may jump straight to step 5, or back from step 7 to step 3, so rebuild the whole state for this step; don't just patch it forward. See `enter` in `sketch-to-solid.scene.ts`: it starts from the initial state, fills in the results of the earlier steps by step number, and keeps the marks the learner made. Also set the step's **key view**: `v.setView("front")`, `v.flyTo(pos, target)` or `v.fit(box, { dir })`.
- A played lesson also needs some methods that act things out (`wiggle`, `growTo`, `draftTo` in `sketch-to-solid.scene.ts`). Use tweens and note `this.gen`, so that after a step change the old tweens no longer write state.
- Action methods (called by panel buttons and sliders): change state with `this.set(patch)`, which emits the state and calls `render()`.
- `render()`: rebuild the geometry from the state. Clear the old geometry with `this.clear(group)`.
- Dragging: see `handle()` in `revolve.scene.ts`. A CSS2D dot; on `pointerdown`, disable the orbit controls; `v.rayOnPlane(ev, plane)` finds where it lands.
- Animation: `v.tweens.run(ms, k => ..., { tag })`. With reduced motion it jumps straight to the result. Explanatory animations take 0.7–1.4 s.
- For updates every frame, use `this.own(v.onFrame(...))`; return true while it is still moving.

Geometry and drawing tools you can use (don't change them; if you need a new one, write it in your own file):

- `three/geom.ts`: `lathe`, `sweepEllipse`, `loft`, `extrude`, `draftedPrism`, `roundedRect`, `filletCorner`, `arc`, `flipFaces`, `capLoop`…
- `three/build.ts`: `face` (a face tagged with feature/role, plus its edge lines), `edges`, `edgeLine`, `line` (a thick line, for sketches), `label`, `tag`, `datumPlane`, `linearDim`, `paint`.
- `three/materials.ts`: the materials on `v.kit`. `model` for faces at rest, `highlight` for faces this step created (accent color), `modified` for faces it changed (orange), `ghost` for a preview of later features. Lines: `edge`, `edgeSoft`, `sketch` (under-defined, blue), `sketchDefined` (fully defined, black/white), `construction` (dashed), `dimension`, `path`.
- `lessons/solids.ts`: prisms with pockets, through holes and side holes (`solid`, `prism`, `rect`, `circle`), closed all round so a section shows them filled; `cnc-tool.ts` draws end mills and drills.
- Colors always come from theme tokens. Never write color values in code.

## The lesson definition

```tsx
const lesson: LessonDef<MyState, MyScene> = {
  id: "my-lesson",           // same as the file name
  codes: ["1.2.6"],          // the curriculum codes it covers (see curriculum.json)
  title: "圆角与倒角",
  create: (v, emit) => new MyScene(v, emit),
  steps: [ { title, label, say, show?, seconds?, params?, task?, extra?, body?, note?, terms? }, ... ],   // 4–8 steps
  takeaways: ["…", "…", "…"],
  idea: { order: ["…"], prompt: "…", check: ["…"] },   // the idea card
  next: { to, label, text },  // optional: where to go next
  overlay: ({ s }) => <SceneChip>…</SceneChip>,  // overlay in the viewport's top-left corner
}
export default lesson
```

- `label`: the short label under this step's segment of the play bar. 2–4 characters in Chinese, a word or two in English. It names the modeling noun or operation the step teaches (「基准面」 datum plane, 「约束」 constraint, 「拉伸」 extrude, 「拔模」 draft), not a sentence. Read in a row, a lesson's labels should be its outline.
- `say`: the narration while playing, one or two sentences: what this step does, why it's done this way, and when it fails. Not which button to click. It is both the voice-over script and the subtitles: it shows above the play bar, following the voice a sentence at a time while playing (split at full stops, and long sentences at commas too), and in full when paused. The right column no longer shows it. So write short sentences that sound natural read aloud and are easy to read. A sentence is best under 30 characters, with long ones broken by commas (`src/tests/unit/cues.test.ts` requires every line it splits into to be at most 40 characters; 120 for the English half). `say: t("中文", "English")` must be a literal (the narration script takes the Chinese by this pattern). How long a step stays depends on its narration's length (without narration, on the text's length, 5–10 seconds); `seconds` is the minimum. While a step's narration is still downloading, its time and the beats in `show` wait for it, for 8 seconds at most; after that the step goes on by time (`components/play/step-clock.ts`).
- `show({ s, c, at, after })`: after `enter(step)`, plays this step out to its result with the controller's action methods. For several beats, use `at(0.4, fn)` (when the step is 40% through, roughly on the word that names it) or `after(ms, fn)`. Both are canceled automatically when the step changes or the learner takes over, and both scale with the playback speed.
- `params({ s, c })`: 「调一调」 (“Try the numbers”), this step's 1–2 key parameters (`ParamSlider`, `Segmented`). Always shown; touching one pauses playback. Find a value where turning it too far breaks it, draw the failure in the scene, and say why (the model case: with too much draft angle, the side walls meet before they reach the top face).
- `task`, `extra`: 「试一试」 (“Try it”), shown while paused. Playback goes on without them. `task.done(state)` ticks only when the learner does it themselves (a demo never ticks it for them). `Predict` (「先猜再看」, guess first, then see) and other extra controls go in `extra`.
- `body`: the step's core idea spelled out, shown directly in the right column under 「多说两句」 (“More on this”), not collapsed: the principle, the reason, common mistakes. Don't repeat what `say` already said; leave it out if there's nothing to add.
- Links in `body` use `components/text-link.tsx`: `TextLink` to another page of this course, `CourseLink` to a sister course (only pages that are live).
- `idea`: the idea card. `order` is the build order, one sentence per step; `prompt` is a request you could send straight to an agent, with the sizes, constraints and order written in; `check` is what to check in the result and where it tends to go wrong.
- `terms` takes command ids from `content/ops.ts` and shows what each package calls the command.

## Teaching principles (from the research in docs/research/report.md, in Chinese)

1. One concept per step, 4–8 steps per lesson. One play-through takes 1–2 minutes, plus a few minutes for stopping to turn parameters.
2. Every step turns on its own to a key view where things can be seen clearly. Don't rely on the learner to orbit.
3. Act changes out in 3D. What the learner can do by hand (drag, click, pull, turn parameters) belongs to the paused state and doesn't block moving on.
4. Where the result is worth predicting, ask first with `Predict`, then reveal it in 3D (do the operation in `onReveal`).
5. Animate only where the change itself is the knowledge. Keep text sparse while playing.
6. No questions, no scores. Real misconceptions go in the narration or the idea card's “check”, written as things to check (「孔距是不是直接标的」, “is the hole spacing dimensioned directly?”), not as unfounded claims about frequency like 「agent 常常……」 (“agents often …”).
7. Teach strategy and design intent explicitly (why it's done this way, when it fails), not just where to click.
8. Don't promise that learning this lets you use any software. Use term cards to compare what each package calls things.

## Copy

- Simplified Chinese, short sentences. A space between Chinese and Latin text, and between Chinese and numbers. Units follow the number directly (`20 mm` is the exception: a space before mm, kept the same across the whole course).
- Quotes are 「」. No exclamation marks, no long sentences starting with 「请」 (“please”).
- Buttons are a verb plus an object, 6 characters or fewer.
- Coordinate convention: Z is up; the top datum plane is XY, the front datum plane XZ, the right datum plane YZ. When you mention SOLIDWORKS, say that it defaults to Y up.

These rules are for the Chinese text. The English half of each `t()` pair follows [`docs/i18n.md`](../i18n.md).

## Checks

```bash
cd app
npx tsc -p tsconfig.app.json --noEmit
npx oxlint src/content/lessons
npx vitest run src/tests/design   # design guards: no color values, etc.
npx playwright test -g <id>       # this lesson's smoke test
```

A lesson registered in `lessons/index.ts` joins the smoke test automatically (`app/e2e/lessons.e2e.ts`). If it fails, the lesson can't be merged or deployed. The test steps through with 「下一步」 (“Next step”) on the play bar to the idea card, then clicks 「完成，下一节」 (“Done, next”). So:

- Every step has to play on even if the learner skips “Try it”: the next step's `enter(step)` enters as usual.
- The viewport has to draw something at every step (never an empty block), and there can be no uncaught exception or `console.error` along the way.
- A played lesson needs narration: after `set -a; source ~/.config/letpot-film/minimax.env; set +a`, run `python3 scripts/voice/build.py lesson <id>` for Chinese and `python3 scripts/voice/build.py --lang en lesson <id>` for English (the English half of each `say`), in `app/`; the files go into `public/voice/lesson/<id>/`. Rerun the language whose `say` you changed; `src/tests/unit/voice.test.ts` checks that every clip matches. Once it's generated, listen through it: are numbers, units and English words read correctly? Add symbols it misreads to the script's `SPOKEN` table. The script needs the maintainer's MiniMax key. External contributors don't need one: CI only warns about narration on pull requests from forks, and a maintainer rebuilds it before merging.
- Before it ships, give the lesson its English title and one-line gist in `app/src/content/en/lessons.ts`; `src/tests/unit/i18n-curriculum.test.ts` checks for them.

- The chapter page shows a drawing on the lesson's card: draw it in `app/src/content/art/<chapter>.tsx` (see “Drawing the chapter page's cards” below); `src/tests/unit/chapter-art.test.ts` checks that none is missing.

How to run them: the “End-to-end tests” section of [`CONTRIBUTING.md`](../../CONTRIBUTING.md#end-to-end-tests) at the root.

# Writing a reading card

Curriculum entries rated 0–1 for how much they need interaction (see `interactive` in `curriculum.json`) are made into reading cards (图文卡): a few short sections, one diagram or one table, and key points. The learning path shows them with a 「图文」 (“Card”) tag, and clicking 「读完了」 (“Done reading”) at the bottom marks one as done. There is no quiz: common misconceptions go in the last section, 「容易弄错的地方」 (“Easy to get wrong”).

## Files

One card, one file: `app/src/content/cards/<curriculum code>.tsx`, e.g. `0.3.2.tsx`, default-exporting a `CardDef` (`cards/types.ts`). Then register it with one line in `cards/index.ts`, in curriculum order. The card is bundled on its own and loaded on demand:

```ts
{ code: "0.3.2", load: () => import("./0.3.2") },
```

Once it's registered, `/learn/card/0.3.2` opens it. The table of contents (`app/src/content/toc.ts`) is ordered by syllabus code. When one code has several kinds of lesson, all of them are listed: the interactive lesson first, then the teardown, then the card.

Reference implementations: `0.3.2.tsx` (a diagram plus a table), `1.5.4.tsx` (code examples).

## CardDef

```tsx
const card: CardDef = {
  code: "0.3.2",                 // same as the file name; must be in curriculum.json
  title: "文件格式：导出时带走了什么",
  minutes: 4,                    // 3–5 minutes to read
  sections: [ { heading, body }, ... ],          // 3–5 sections, the last one 「容易弄错的地方」; body in <p>, <ul>, <ol>, <code>
  figure: { Figure: () => <Svg …>…</Svg>, caption, after: 0 },   // optional: drawn after this section
  table: { caption, head, rows, after, nowrap, note },           // optional
  terms: { ops: ["hole"], concepts: ["tnp"] },   // command ids from ops.ts, concept ids from terms.ts
  takeaways: ["…", "…", "…"],
  sources: [ { title, publisher, url }, ... ],   // at least one, as an http(s) link
  related: { lessons: ["feature-tree"], teardowns: ["mug"], cards: ["1.3.6"] },
}
export default card
```

- Diagrams use `Svg`, `T` (text) and `Arrow` from `components/card-figure.tsx`. The canvas is at most 320 wide, and text uses the default `text-small`: on a phone the SVG shows at about 1:1, so text is never smaller than 12px. Colors come only from theme classes (`text-primary`, `fill-muted`, `text-muted-foreground`…); lines default to `currentColor`.
- Write `Figure` as an arrow function in the object, and give helper functions lowercase names, so the card file doesn't trigger oxlint's fast-refresh warning.
- Hatching uses `<pattern>`, with the card's code in its id (e.g. `card-124-hatch`), so it doesn't clash with other SVGs.
- Tables scroll sideways on a phone. Put columns that mustn't wrap, like standard numbers and part numbers, in `nowrap`.

## Content

- Every fact needs a source, listed in `sources`. First choice: each package's official help (the Chinese edition), the standard itself or its record on the national standards platform, and vendors' technical documents. Second: authoritative references. Don't copy the original; say it in your own words, and quote at most one short sentence per card.
- Command names follow each package's official Chinese interface and agree with what `ops.ts` and `terms.ts` already say. When packages name a command differently, use a comparison table.
- Engineering conventions follow GB (the Chinese national standards), with the standard's number. Standards get revised, so check that it's current before you write.
- Real misconceptions go in the last section, 「容易弄错的地方」 (written as 「容易以为……，其实……」, “it's easy to think …, but in fact …”), not into questions.
- If you're not sure of a claim, leave it out, or write 「以帮助为准」 (“the help is authoritative”) or 「因版本而异」 (“varies by version”).

## Checks

`src/tests/unit/cards.test.ts`, part of `npm run check`, checks that: every card is registered, in curriculum order; its code is in the syllabus; it has 3–5 sections and the last is 「容易弄错的地方」; it has no `quiz`; it has at least one http(s) source; and the commands, concepts, lessons, teardowns and cards it refers to all exist.

# Drawing the chapter page's cards

On a chapter page every lesson, reading card and teardown is a card with a drawing on the left. The drawings are in `app/src/content/art/<chapter>.tsx`, whose default export is `{ "<lesson id / card code / model id>": drawing }`; `src/tests/unit/chapter-art.test.ts` fails when one is missing.

- The 320 × 180 canvas, line widths, greys and how colour is used are the same as in the other courses of the series: see [示意图](https://github.com/linjiejim/jim-learn/blob/main/docs/kit.md#示意图) in jim-learn (in Chinese). The shared parts come from `jim-learn/kit/art`.
- Solid things use the isometric parts in `app/src/content/art/parts/`, worked out from the real projection, never by eye. Z is up.
- One drawing says the one idea of its lesson, with one colour on the feature being taught. A teardown's drawing shows the order or the thinking behind the model, not what the finished part looks like.
- Leave words out where you can; where you can't, write `t("中文", "English")`.
