# File format versions and packages

[简体中文](file-format.md) · English

Parts (`*.turnery.json`), assemblies (`*.turnery-asm.json`) and shared parameter files (`*.params.json`) are JSON that people, agents and git all change. This page covers two things: how an older Turnery treats a file that uses something added to the format later, and what goes into a `.turnery` package and what is checked when one is opened.

## Format versions

The code is in [`app/src/studio/format.ts`](../../app/src/studio/format.ts).

- **Version 1** is everything the format had when versions were introduced, listed path by path in [`format-baseline.json`](../../app/src/studio/format-baseline.json). Paths look like `features[]<op=extrude>.distance` (a field), `features[]<op=thread>` (a kind of feature) or `features[]<op=import>.mode=cut` (an option). Face, edge and plane selectors are listed once each, as `#FaceSelector.normal` and so on.
- **Everything added since** (each op, field and option) is registered in `SINCE`: path → version (2, 3…) and the first release that reads it.
- **The header**: a file that uses only version-1 things has none and opens in any version. A file that uses something newer is saved with this at the top:

  ```json
  "turnery": { "format": 2, "app": "0.22.0" }
  ```

  `format` is the newest version the file uses, `app` the first release that reads it.
- **An older version meeting a newer file** doesn't open it. It says to update to `app` (the web workbench is always the latest) and writes nothing to the file. The parts of an assembly, shared parameter files and packages follow the same rule.
- **A newer version always reads older files.** If a field ever changes meaning, its path is registered again with a new version, and files with a lower version are migrated as they are read.

### Adding to the format

After a change to a feature's schema ([`features/<op>/meta.ts`](../../app/src/studio/features), [`features/fields.ts`](../../app/src/studio/features/fields.ts)) or to the rest of the format in [`dsl.ts`](../../app/src/studio/dsl.ts) (a new `op`, a new field, a new `enum` option), `format.test.ts` lists the paths not registered yet. Add each one to `SINCE`:

```ts
export const SINCE: Record<string, { rev: number; app: string }> = {
  "checks[]<kind=bed>.fits": { rev: 2, app: "0.22.0" },
}
```

- What one release adds shares one version number; `app` is the release that will ship it.
- Never add to `format-baseline.json`: that is version 1 as it was.
- The test only sees new paths. It can't see a looser value range (a limit raised from 200 to 500, say), but an older version refuses the new values, so register that too.

## Project manifest, part info and folders

- **`turnery-project.json`** (at the project root, optional): `{ "name", "description", "entry", "cover" }`, every field optional; `entry` and `cover` are paths relative to the root. The desktop app's start page lists a project by its `name`, `description` and `cover` (a png, jpg or webp inside the project); without a `cover` it looks for `cover.png` or `cover.jpg` at the root. The code is in [`app/src/desktop/core/project.ts`](../../app/src/desktop/core/project.ts).
  - The project root is the first folder, going up from the folder of the opened file, that has one, looking no higher than the folder below the home folder; with none, it is guessed as before (the folder with an assembly in it). With a manifest, the root is the same however deep the part you open.
  - The left panel shows `name` (the folder's name when it has none); opening the project opens `entry` first (when it is missing or the file isn't there, the old choice).
  - Its name doesn't end in `.turnery.json`, so a scan never takes it for a part.
  - A new project (`open_project` with `create`) gets one and a `.gitignore` (ignoring `exports/` and `.turnery/`); ones that are already there are kept.
- **Part info `info`**: a part, an assembly and a component in an assembly can carry it, with `title`, `partNumber`, `material`, `supplier`, `category`, `tags` and `description`, all optional. It is registered as format version 3 (0.23.0). It is for people, the parts list and the component library, and never changes the shape: no geometry cache key contains it, so editing it rebuilds nothing. The parts list (`export` `bom`) gets part number, material and supplier columns when anything has one, and what a component says wins over its part file. `set_tree` without `info` keeps the old one; change it with `set_info`.
- **Folder layout** (recommended, not required): split a big project into folders by function, each holding its own subassembly and parts; `lib/` for parts copied from the component library, `refs/` for bought-in STEP files, `exports/` for exports, `archive/` for archived files.

## Notes and a shared space's description

- **Notes** (`<name>.notes.json` beside a part, `<name>.asm.notes.json` beside an assembly): `{ "next", "notes": [...] }`, code in [`app/src/desktop/core/notes.ts`](../../app/src/desktop/core/notes.ts). Each note has an `id`, `n` (the number on the pin), `text`, `status` and so on. In a project of a shared space (#176) a note also records `author` (the writer's GitHub name), `editedAt`, `statusAt` and `statusBy`; its `id` is like `n3-k2x9`, the letters keeping notes written on two machines at once apart, and a framed area's picture is saved as `<id>.png`. These fields came with 0.27.0, without a header: an older Turnery reads the new notes and keeps the fields it doesn't know as they are; the new one reads old notes as before.
- **`turnery-space.json`** (at the top of a shared space's repository): `name` is the space's name, `include` the file name patterns it also syncs ([`studio.md`](studio.md), "共享空间"). When the space's files use a newer format, the commit that pushes them writes the same header model files carry here, `"turnery": { "format", "app" }`, raising it only; one newer than this Turnery reads means it pulls and doesn't push, and says to update.

## `.turnery` packages

The code is in [`app/src/desktop/core/package.ts`](../../app/src/desktop/core/package.ts). A package is a zip:

| File | What it holds |
| --- | --- |
| `turnery-package.json` | What it is: `kind: "turnery-package"`, `format` (the newest version any file in it uses), `app`, `title`, `entry` (the part or assembly to open), `files` (every model file), `preview`, `madeWith` (the Turnery that made it), `from` (the template or package the project came from) |
| The model's files | The entry and every file it reads through `uses`, `import` and `component`, in their folders as they were, relative to the deepest folder holding them all |
| `preview.png` | A picture, when the window could draw one |

- **Left out**: notes left in the window (`*.notes.json`), chats, exports, the project's `turnery-project.json` (an older Turnery must still be able to open the package) and anything else in the folder.
- **Can't be packed**: a model that refers to a file by an absolute path, or uses a file outside the project folder or one that isn't a part, assembly, shared parameter or STEP file; more than 100 MB or 200 files.
- **Opening checks the whole package first** and writes nothing if anything fails:
  - the manifest is malformed, or from a newer version than this Turnery;
  - a path isn't a plain relative path inside the package (`..`, absolute, a name starting with `.`);
  - a listed file is missing, or isn't a part, assembly, shared parameter file or STEP file;
  - a part or assembly uses a file (through `uses`, `import` or `component`) that isn't in the package: an absolute path, a `..` that climbs out of it, a file it doesn't list;
  - a feature tree goes past the limits the web import uses ([`limits.ts`](../../app/src/studio/limits.ts)), or a STEP file doesn't start with `ISO-10303-21`;
  - a file inflates to more than the zip says it holds.
- **Once opened**, it is a new project (in `~/.turnery/projects` in the desktop app, in the browser in the web workbench) with a `.turnery-origin.json` saying where it came from and a `turnery-project.json` that Turnery makes (`name` is the package's title, `entry` its entry); a package made from that project carries it as `from`. A component copied from the component library into `lib/<name>/` has a `.turnery-origin.json` too, with `library`: `id` (the library's id), `hash` (the library's content hash when it was copied: the sha256 of the entry file and what it reads, by path order, without `preview.png`) and `files` (which files that hash is of).

The template library uses packages too: the build makes one per template and language ([`templates.en.md`](templates.en.md)).
