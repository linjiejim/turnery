# Writing a template

[简体中文](templates.md) · English

A template is a ready-made parametric model people start from and change. The site's [templates page](https://turnery.linjiejim.com/en/templates), the web workbench's “New from a template…”, the desktop app's welcome page and agents' `template` tool all read [`templates/`](../../templates) at the top of the repository.

## What a template is

A folder whose name is its id (lowercase letters, digits, dashes):

```
templates/knob/
  template.json
  knob.turnery.json          the model's files: parts, assemblies, shared parameters, STEP, laid out like a project
  preview.png
```

`template.json`:

```json
{
  "title":   { "zh": "旋钮", "en": "Knob" },
  "summary": { "zh": "一句话：是什么、能改什么", "en": "One sentence: what it is, what you can change" },
  "try":     { "zh": "一个马上能试的改法", "en": "One change to try right away" },
  "category": "workshop",
  "entry": "knob.turnery.json",
  "en": { "握持棱": "Grip ridges", "D 形轴孔": "D-shaped bore" }
}
```

- `category` is the shelf it goes on, required: `storage`, `home`, `workshop`, `plants`, `mechanisms` (mechanisms and toys) or `kits` (model kits). They are `TEMPLATE_CATEGORIES` in `app/src/desktop/core/templates.ts`, with their names in both languages.
- `featured` is optional, a number: it puts the template among the featured ones, lower numbers first. The desktop welcome page's row shows the first 4, and the library's “All” tab starts with all of them. No two templates share a number. Most templates leave it out.
- The order: shelf by shelf in the order above; on each, the featured ones first, then the ones with fewer files (single parts) before the big assemblies, then by id.
- `entry` is the part or assembly a template opens with. Every file the model reads (`uses`, `import`, `component`) must be in the folder, by a relative path.
- The model's files are written in Chinese (feature names, design intents, parameter notes, checks' `said`, part names). `en` is a dictionary: every string in the files that contains Chinese, and its English. An English user's copy has each of those strings replaced (part names used as keys too), so a part name stays the same wherever it appears. One missing and the build fails.

## What the model must pass

- Every feature has an id, a short name and a real design intent (why it is done this way, what follows when a parameter changes); parameters have short English names, each with a `paramNotes` line.
- Every number that defines it is a check (`size` for the outer size, `thickness` for walls, `holes`…), plus the three printing checks: `overhang` (with the real print orientation), `min_wall` (0.8 for a 0.4 nozzle) and `bed` (the area on the bed; only with `fits: [256, 256, 256]` does it check that the part fits the printer, so a check that says it fits needs it).
- It builds on the kernel with no failed step and passes every check: `app/src/tests/unit/templates-build-*.test.ts` check this for each template, dealt over those files so they build side by side. To build only some (in `app/`, ids separated by commas): `TURNERY_TEMPLATES=tf18-turbofan npx vitest run templates-build`. A pull request builds only the templates it changes, and all of them when it changes the kernel, the engine or the dependencies (`app/e2e/select.mjs`). By hand: `desktop/bin/turnery check --no-app --part <file>`.

## The preview

```bash
cd desktop
node scripts/build.mjs
node scripts/template-previews.mjs knob
```

It opens the template in a windowless Turnery (with a temporary `TURNERY_HOME`, never your own `~/.turnery`) and writes a 1200 × 900 `preview.png`, the same picture “Export view” makes. It needs python3 and Pillow.

## The build

`app/scripts/templates.ts` checks every template and writes the library as a folder: `index.json`, two packages per template (`<id>.turnery` in Chinese, `<id>.en.turnery` in English) and the previews. The site writes it to `app/public/templates/` on `npm run dev` and `npm run build`; the desktop build writes it to `desktop/dist/templates/`. The package format is in [`file-format.en.md`](file-format.en.md).

## Contributing one

Open a pull request that adds the template's folder, or attach the `.turnery` package to an issue and we'll turn it into a template.
