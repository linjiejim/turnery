/**
 * Post-build step (runs after `vite build`, see package.json).
 *
 * The site is a single-page app, so every route used to share one
 * index.html with one <title>. Crawlers and link previews (WeChat, X,
 * search engines) never run JavaScript, so they saw the same title for
 * every lesson. This writes a copy of dist/index.html per page, with that
 * page's <title>, description, canonical URL and Open Graph / Twitter tags:
 *
 *   dist/index.html                      home (also the fallback for unknown routes)
 *   dist/learn/index.html                the fixed pages (learn, learn/teardown, learn/atlas, …)
 *   dist/learn/<chapter>/index.html      every chapter (curriculum module: learn/1.2)
 *   dist/learn/lesson/<id>/index.html    every registered lesson
 *   dist/learn/card/<code>/index.html    every card
 *   dist/learn/teardown/<id>/index.html  every baked model
 *   dist/en/…/index.html                 the English twin of every page
 *
 * plus dist/sitemap.xml and dist/robots.txt. Addresses from before the learning section (/lesson/<id>,
 * /card/<code>, /teardown, /atlas, /glossary, each also under /en) get a copy of the page they moved to,
 * with its canonical link: link previews still work, search engines take the new address, and the app
 * moves the browser on (App.tsx). They stay out of the sitemap. The copies load the same
 * bundle, so the app takes over as usual. The server must try
 * `{path}/index.html` before falling back to /index.html (docs/deploy.md).
 *
 * Titles and descriptions come from src/lib/page-meta.ts, which the app
 * also uses for document.title; Vite's module runner loads it here.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { runnerImport } from "vite"

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const dist = path.join(app, "dist")

const load = async (file) => {
  const { module } = await runnerImport(path.join(app, file), {
    root: app,
    logLevel: "error",
    resolve: { alias: { "@": path.join(app, "src") } },
  })
  return module
}

const meta = await load("src/lib/page-meta.ts")
const { movedPath } = await load("src/lib/learn-paths.ts")
// Both languages in one run: the English lesson and card titles come in here (on the site, only /en pages load them).
meta.setEnglishTitles(await load("src/content/en/all.ts"))
const { localizeIndex } = await load("src/content/en/teardowns.ts")
const { SITE_URL } = await load("src/lib/site.ts")
const models = JSON.parse(await readFile(path.join(dist, "models", "index.json"), "utf8"))

// The link-preview image, one per language. The English one is made from docs/brand/social-card.html.
const OG_IMAGE = {
  path: { zh: "/og.png", en: "/og-en.png" },
  width: 1200,
  height: 630,
  alt: {
    zh: "Turnery：看懂每一个特征是怎么长出来的。图中马克杯的把手由扫掠生成",
    en: "Turnery: your agent builds, the kernel checks, you steer. A sensor enclosure beside its check list, one check flagged",
  },
}

/** The English address of a Chinese page: / → /en, /learn → /en/learn. */
const enPath = (p) => (p === "/" ? "/en" : `/en${p}`)
/** A page and its English twin, each naming the other. */
const twins = (p, metaIn) => [
  { path: p, ...metaIn("zh"), lang: "zh", twin: enPath(p) },
  { path: enPath(p), ...metaIn("en"), lang: "en", twin: p },
]
const modelsEn = localizeIndex(models)
const fixed = Object.keys(meta.staticPages("zh"))

/** @type {{ path: string, title: string | null, description: string, lang: "zh" | "en", twin?: string }[]} */
const pages = [
  ...Object.entries(meta.staticPages("zh")).map(([p, m]) => ({ path: p, ...m, lang: "zh", twin: enPath(p) })),
  ...fixed.map((p) => ({ path: enPath(p), ...meta.staticPages("en")[p], lang: "en", twin: p })),
  // Lessons, cards and teardowns: English titles and summaries from the catalog, each paired with its
  // Chinese page.
  ...meta.chapterPaths().flatMap((p) => twins(p, (lang) => meta.chapterPageMeta(p.slice("/learn/".length), lang))),
  ...meta.lessonPaths().flatMap((p) => twins(p, (lang) => meta.lessonPageMeta(p.slice("/learn/lesson/".length), lang))),
  ...Object.values(models).flatMap((m) => twins(`/learn/teardown/${m.id}`, (lang) => meta.teardownPageMeta(lang === "en" ? modelsEn[m.id] : m, lang))),
  ...meta.cardPaths().flatMap((p) => twins(p, (lang) => meta.cardPageMeta(p.slice("/learn/card/".length), lang))),
]

/** The address a page had before the learning section, if it had another one (checked against the app's own table). */
function oldPath(p) {
  const en = p.startsWith("/en/")
  const bare = en ? p.slice("/en".length) : p
  const m = bare.match(/^\/learn\/((?:lesson|card|teardown)(?:\/[^/]+)?|atlas|glossary)$/)
  if (!m) return null
  const old = `/${m[1]}`
  if (movedPath(old) !== bare) throw new Error(`prerender: ${old} doesn't move to ${bare} (lib/learn-paths.ts)`)
  return en ? `/en${old}` : old
}
const moved = pages.flatMap((page) => {
  const old = oldPath(page.path)
  return old ? [{ old, page }] : []
})
for (const p of pages) {
  if (!/^\/([\w.-]+(\/[\w.-]+)*)?$/.test(p.path) || p.path.includes("..")) throw new Error(`prerender: unsafe path ${p.path}`)
  if (!p.description) throw new Error(`prerender: no description for ${p.path}`)
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const absolute = (p) => `${SITE_URL}${p}`
const BEGIN = "<!-- page-meta -->"
const END = "<!-- /page-meta -->"

// dist/index.html is rewritten below; drop a block left by an earlier run so this stays idempotent.
const template = (await readFile(path.join(dist, "index.html"), "utf8")).replace(new RegExp(`\\s*${BEGIN}[\\s\\S]*?${END}`), "")
if (!/<title>[\s\S]*?<\/title>/.test(template) || !template.includes("</head>")) throw new Error("prerender: dist/index.html has no <title> or </head>")

function render(page) {
  const title = meta.documentTitle(page.title, page.lang)
  const en = page.lang === "en"
  // A page with a twin in the other language names both, and the Chinese one as the default.
  const zhUrl = page.twin ? absolute(en ? page.twin : page.path) : null
  const enUrl = page.twin ? absolute(en ? page.path : page.twin) : null
  const url = absolute(page.path)
  const image = absolute(OG_IMAGE.path[page.lang])
  const tags = [
    `<meta name="description" content="${esc(page.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(meta.SITE_NAME)}" />`,
    ...(zhUrl
      ? [
          `<link rel="alternate" hreflang="zh-CN" href="${zhUrl}" />`,
          `<link rel="alternate" hreflang="en" href="${enUrl}" />`,
          `<link rel="alternate" hreflang="x-default" href="${zhUrl}" />`,
        ]
      : []),
    `<meta property="og:locale" content="${en ? "en_US" : "zh_CN"}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${esc(OG_IMAGE.alt[page.lang])}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ]
  return template
    .replace(/<html lang="[^"]*"/, `<html lang="${en ? "en" : "zh-CN"}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace("</head>", `  ${BEGIN}\n    ${tags.join("\n    ")}\n    ${END}\n  </head>`)
}

const dirOf = (p) => (p === "/" ? dist : path.join(dist, ...p.split("/").filter(Boolean)))
for (const page of pages) {
  await mkdir(dirOf(page.path), { recursive: true })
  await writeFile(path.join(dirOf(page.path), "index.html"), render(page))
}
for (const { old, page } of moved) {
  if (!/^\/([\w.-]+(\/[\w.-]+)*)?$/.test(old) || old.includes("..")) throw new Error(`prerender: unsafe path ${old}`)
  await mkdir(dirOf(old), { recursive: true })
  await writeFile(path.join(dirOf(old), "index.html"), render(page))
}

const sitemap = [
  `<?xml version="1.0" encoding="UTF-8"?>`,
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
  ...pages.map((p) => `  <url><loc>${esc(absolute(p.path))}</loc></url>`),
  `</urlset>`,
  ``,
].join("\n")
await writeFile(path.join(dist, "sitemap.xml"), sitemap)
await writeFile(path.join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${absolute("/sitemap.xml")}\n`)

console.log(`prerender: ${pages.length} pages, ${moved.length} moved addresses, sitemap.xml, robots.txt`)
