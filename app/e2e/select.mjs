// What a pull request's checks run, from the files it changes (.github/workflows/ci.yml). Run from app/:
//
//   git diff --name-only "$BASE"...HEAD | node e2e/select.mjs [--full]
//
// prints lines for $GITHUB_OUTPUT:
//
//   app=false     nothing under app/ or templates/ changed (and not ci.yml): no app checks, no end-to-end run
//   full=true     every lesson and teardown: the change touches what all of them run through
//   grep=…        otherwise the smoke run (no @full tag) plus the lessons and teardowns the change touches
//   shards=[…]    how many jobs the run is split over (e2e/shard.mjs)
//   templates=…   the templates the unit tests build on the kernel (TURNERY_TEMPLATES for app-check,
//                 src/tests/unit/template-builds.ts): all when the change touches what builds them, else the
//                 template folders it changes (comma-separated ids), else none
//
// --full (by hand, or the e2e:full label on the pull request) asks for the full run whatever changed.
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dirname, "../..")
const at = (file) => path.join(root, file)

// What every lesson or every teardown runs through: the renderer, the player, the lesson and teardown
// pages, shared scene code, the walk itself, the dependencies, and this pipeline.
const SHARED = [
  /^app\/src\/three\//,
  /^app\/src\/components\/play\//,
  /^app\/src\/components\/(viewport|lesson-ui)\.tsx$/,
  /^app\/src\/components\/viewer-context\.ts$/,
  /^app\/src\/routes\/(lesson|teardown)\.tsx$/,
  /^app\/src\/content\/procedural\//,
  /^app\/playwright\.config\.ts$/,
  /^app\/package(-lock)?\.json$/,
  /^\.github\/workflows\/ci\.yml$/,
]

const SHARDS = { full: 6, smoke: 3 }

// What every template's build runs through: the kernel and the engine with what they use, the dependencies,
// the build tests themselves, this pipeline, and a file in templates/ outside any template's folder.
const EVERY_TEMPLATE = [
  /^app\/src\/(studio|desktop\/core|lib)\//,
  /^app\/patches\//,
  /^app\/package(-lock)?\.json$/,
  /^app\/vite\.config\.ts$/,
  /^app\/src\/tests\/unit\/(template-builds\.ts|templates-build-\d+\.test\.ts|templates\.test\.ts)$/,
  /^app\/e2e\/select\.mjs$/,
  /^\.github\/workflows\/ci\.yml$/,
  /^templates\/[^/]+$/,
]

/** The templates to build: "all", "none", or the ids of the template folders the change touches. */
function templatesFor(files, full) {
  if (full || files.some((f) => EVERY_TEMPLATE.some((re) => re.test(f)))) return "all"
  const ids = new Set()
  for (const f of files) {
    const m = /^templates\/([^/]+)\//.exec(f)
    // A template the change deletes has nothing left to build.
    if (m && statSync(at(`templates/${m[1]}`), { throwIfNoEntry: false })?.isDirectory()) ids.add(m[1])
  }
  return ids.size ? [...ids].sort().join(",") : "none"
}

export function select(files, { full = false } = {}) {
  // templates/ is built into the site and checked by the app's unit tests (templates.test.ts and
  // templates-build-*.test.ts).
  const app = files.some((f) => f.startsWith("app/") || f.startsWith("templates/") || f === ".github/workflows/ci.yml")
  if (!app && !full) return { app: false }
  const templates = templatesFor(files, full)
  const lessons = new Set()
  const teardowns = new Set()
  for (const f of files) {
    if (SHARED.some((re) => re.test(f))) full = true
    let m
    if ((m = /^app\/e2e\/(.+)$/.exec(f))) {
      // A spec with no @full test is all in the smoke run; the rest (the lesson and teardown walks, the
      // fixtures, these scripts) can change any test.
      const spec = /\.e2e\.ts$/.test(m[1]) && (!existsSync(at(f)) || !readFileSync(at(f), "utf8").includes("@full"))
      if (!spec) full = true
    } else if ((m = /^app\/src\/content\/lessons\/([^/.]+)\.[^/]+$/.exec(f))) {
      // A lesson is <id>.tsx and its <id>.*.ts; index.ts lists them, and any other file there is shared.
      if (existsSync(at(`app/src/content/lessons/${m[1]}.tsx`))) lessons.add(m[1])
      else if (m[1] !== "index") full = true
    } else if ((m = /^app\/public\/models\/([^/]+)\//.exec(f))) {
      teardowns.add(m[1])
    }
  }
  if (full) return { app: true, full: true, shards: SHARDS.full, templates }
  const ids = (kind, set) => (set.size ? [`${kind}/(${[...set].sort().join("|")})(?= )`] : [])
  const picked = [...ids("lesson", lessons), ...ids("teardown", teardowns)]
  // Playwright matches --grep against "file title… @tags": no @full tag, or one of the picked pages.
  const grep = ["^(?!.*@full)", ...picked.map((p) => `/learn/${p}`)].join("|")
  return { app: true, full: false, grep, lessons: [...lessons].sort(), teardowns: [...teardowns].sort(), shards: SHARDS.smoke, templates }
}

if (process.argv[1] === import.meta.filename) {
  const files = readFileSync(0, "utf8").split("\n").map((l) => l.trim()).filter(Boolean)
  const s = select(files, { full: process.argv.includes("--full") })
  const out = [`app=${s.app}`]
  if (s.app) {
    out.push(`full=${s.full}`, `grep=${s.grep ?? ""}`, `shards=${JSON.stringify(Array.from({ length: s.shards }, (_, i) => i + 1))}`, `templates=${s.templates}`)
    const run = s.full ? "Full run: every lesson and teardown." : `Smoke run${s.lessons.length + s.teardowns.length ? `, plus ${[...s.lessons, ...s.teardowns].join(", ")}` : ""}.`
    const built = s.templates === "all" ? "every template" : s.templates === "none" ? "no template" : `the templates ${s.templates.split(",").join(", ")}`
    console.error(`${run} Builds ${built}.`)
  } else console.error("Nothing under app/ or templates/ changed: no app checks, no end-to-end run.")
  console.log(out.join("\n"))
}
