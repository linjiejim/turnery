import { LESSONS } from "@/content/lessons"
import { CARDS } from "@/content/cards"
import curriculum from "@/content/curriculum.json"
import type { CURRICULUM_EN } from "@/content/en/curriculum"
import type { LESSONS_EN } from "@/content/en/lessons"
import { EN } from "@/content/en/ready"
import type { ModelIndexEntry } from "@/three/model-index"
import { locale, type Locale } from "@/lib/i18n"

/**
 * Title and description of every page. The browser uses the titles
 * (document-title.ts); the post-build script (scripts/prerender.mjs) writes
 * both into a static HTML copy per route, for crawlers and link previews
 * that never run JavaScript. Keep this module free of heavy imports: it is
 * loaded by Node at build time.
 *
 * Every function takes the language (default: the page's). Every page exists in both, and the build
 * writes an English copy of each under /en; lessons, cards and teardowns take their English titles and
 * summaries from the catalog (content/en/*).
 */
export type PageMeta = {
  /** Page name; null on the home page, which shows the site name alone. */
  title: string | null
  /** One or two plain sentences, about 80 characters at most (link previews cut the rest). */
  description: string
}

/**
 * English titles of lessons and cards: on English pages the tables content/en/ready.ts loaded; the
 * build, which writes both languages in one run, passes them in (scripts/prerender.mjs).
 */
let english: { lessons: typeof LESSONS_EN; curriculum: typeof CURRICULUM_EN } | null = EN ? { lessons: EN.LESSONS_EN, curriculum: EN.CURRICULUM_EN } : null
export function setEnglishTitles(tables: { LESSONS_EN: typeof LESSONS_EN; CURRICULUM_EN: typeof CURRICULUM_EN }) {
  english = { lessons: tables.LESSONS_EN, curriculum: tables.CURRICULUM_EN }
}

export const SITE_NAME = "Turnery"
const TAGLINE: Record<Locale, string> = { zh: "工业建模互动课", en: "Parametric CAD your agent builds, and a course on how it's made" }
export const SITE_TAGLINE = TAGLINE[locale]

/** Pages with a fixed path, in sitemap order. */
const STATIC_ZH: Record<string, PageMeta> = {
  "/": {
    title: null,
    description: "中文、讲概念、不绑定软件的 3D 工业建模互动课。每个概念配一个能亲手操作的 3D 场景，真实零件按特征树一步步重建。",
  },
  "/learn": {
    title: "学习",
    description: "一条主线：空间与读图、参数化零件、装配与图纸、为制造而设计；两个选修方向：曲面造型、产品设计。3D 互动课、图文卡和真实零件拆解，没有考试。",
  },
  "/learn/teardown": {
    title: "案例拆解",
    description: "真实零件按特征树一步步重建：几何由 build123d 和 OpenCascade 内核算出，每个面都标明是哪一步生成或修改的。",
  },
  "/learn/atlas": {
    title: "工具图鉴",
    description: "每个建模命令一张卡：它做什么、要什么输入、常见的坑，以及在 SOLIDWORKS、Fusion、Onshape 等软件里分别叫什么。",
  },
  "/learn/glossary": {
    title: "术语表",
    description: "同一个建模命令在 8 个软件里的叫法对照，以及基准、设计意图、拓扑命名、自由度等概念卡。",
  },
  "/studio": {
    title: "工作台",
    description: "在浏览器里亲手建参数化零件：表单式的草图和特征，改一个数就实时重建，可以回滚、回放、调整顺序，课后练习也在这里做。几何由 OpenCascade 算出，可导出 STEP、STL、3MF 和 build123d 代码。",
  },
  "/templates": {
    title: "模板",
    description: "现成的参数化模型：传感器外壳、旋钮、理线夹、水培种植箱……每个都带着尺寸和打印核对。在浏览器里打开改参数，下载 .turnery 分享包，或者让你的 agent 从它开始。",
  },
  "/desktop": {
    title: "桌面版",
    description: "Turnery 桌面版：让本机的 coding agent（Claude Code、Codex）通过 MCP 建参数化零件，项目和装配、导入 STEP、自动核对尺寸和间隙。macOS。",
  },
}

const STATIC_EN: Record<string, PageMeta> = {
  "/": {
    title: null,
    description: "Parametric CAD that your coding agent builds and you can read, check and change, plus a hands-on course on how parts are modeled: interactive 3D lessons and real parts rebuilt feature by feature.",
  },
  "/learn": {
    title: "Learn",
    description: "One main line: space and drawings, parametric parts, assemblies and drawings, design for manufacturing; two electives: surfaces and product design. 3D lessons, cards and teardowns, with no tests.",
  },
  "/learn/teardown": {
    title: "Teardowns",
    description: "Real parts rebuilt feature by feature. The geometry comes from build123d and the OpenCascade kernel; every face says which step made or changed it.",
  },
  "/learn/atlas": {
    title: "Command atlas",
    description: "One card per modeling command: what it does, what it needs, the usual pitfalls, and what it is called in SOLIDWORKS, Fusion, Onshape and others.",
  },
  "/learn/glossary": {
    title: "Glossary",
    description: "What the same modeling command is called in 8 CAD packages, and concept cards for datums, design intent, topological naming and degrees of freedom.",
  },
  "/studio": {
    title: "Workbench",
    description: "Build parametric parts by hand in your browser: form-style sketches and features that rebuild as you type, a feature tree you can roll back, replay and reorder, and the lessons’ practices. OpenCascade runs in your browser; export STEP, STL, 3MF and build123d code.",
  },
  "/templates": {
    title: "Templates",
    description: "Ready-made parametric models: a sensor enclosure, a knob, a cable clip, a hydroponic planter and more, each with its dimensions and printing checks. Change them in your browser, download the .turnery package, or have your agent start from one.",
  },
  "/desktop": {
    title: "Desktop app",
    description: "Turnery for macOS: Claude Code, Codex or any MCP agent builds parametric parts and assemblies, imports STEP and checks dimensions and clearances on every rebuild.",
  },
}

/** The fixed pages in a language. */
export const staticPages = (lang: Locale = locale) => (lang === "en" ? STATIC_EN : STATIC_ZH)

/** The fixed pages in the page's language. */
export const STATIC_PAGES = staticPages()

/** A registered lesson's page, or undefined for an unknown id. */
export function lessonPageMeta(id: string, lang: Locale = locale): PageMeta | undefined {
  const l = LESSONS.find((x) => x.id === id)
  if (!l) return undefined
  const en = english?.lessons[l.id]
  return lang === "en"
    ? { title: en?.title ?? l.title, description: `Interactive lesson, about ${l.minutes} min. ${en?.gist ?? l.gist}` }
    : { title: l.title, description: `互动课，约 ${l.minutes} 分钟。${l.gist}` }
}

/** A 图文卡 page: title and goal come from the curriculum. */
export function cardPageMeta(code: string, lang: Locale = locale): PageMeta | undefined {
  if (!CARDS.some((c) => c.code === code)) return undefined
  for (const t of curriculum.tracks)
    for (const m of t.modules)
      for (const l of m.lessons) {
        if (l.id !== code) continue
        const en = english?.curriculum.lessons[l.id]
        return lang === "en" ? { title: `${en?.title ?? l.title} · Card`, description: `Card ${l.id}: ${en?.goal ?? l.goal}.` } : { title: `${l.title} · 图文卡`, description: `图文卡 ${l.id}：${l.goal}。` }
      }
  return undefined
}

/** Every card path that gets its own HTML copy. */
export const cardPaths = () => CARDS.map((c) => `/learn/card/${c.code}`)

export function teardownPageMeta(m: Pick<ModelIndexEntry, "kind" | "title" | "subtitle" | "teaches">, lang: Locale = locale): PageMeta {
  if (lang === "en")
    return {
      title: `${m.title} · Teardown`,
      description: `${m.title}, ${m.kind === "assembly" ? "an assembly taken apart" : "rebuilt feature by feature"}: ${m.subtitle}.`,
    }
  const what = m.kind === "assembly" ? "装配拆解" : "按特征树重建"
  return {
    title: `${m.title} · 案例拆解`,
    description: `${m.title}${what}：${m.subtitle}。${m.teaches.length ? `要点：${m.teaches.slice(0, 3).join("、")}。` : ""}`,
  }
}

/** A chapter of the learning section (a curriculum module, /learn/1.2): what it covers. */
export function chapterPageMeta(id: string, lang: Locale = locale): PageMeta | undefined {
  for (const t of curriculum.tracks)
    for (const m of t.modules) {
      if (m.id !== `M${id}`) continue
      const en = english?.curriculum
      const title = lang === "en" ? (en?.modules[m.id]?.title ?? m.title) : m.title
      const topics = m.lessons.map((l) => (lang === "en" ? (en?.lessons[l.id]?.title ?? l.title) : l.title))
      return lang === "en"
        ? { title: `${title} · Learn`, description: clip(`The “${title}” chapter: ${topics.join("; ")}.`, 180, "; ") }
        : { title: `${title} · 学习`, description: clip(`「${title}」这一章：${topics.join("、")}。`, 110, "、") }
    }
  return undefined
}

/** Every chapter path that gets its own HTML copy. */
export const chapterPaths = () => curriculum.tracks.flatMap((t) => t.modules.map((m) => `/learn/${m.id.replace(/^M/, "")}`))

/** A description cut to what link previews show, at a list separator (English titles have commas of their own). */
function clip(text: string, max: number, sep: string) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const at = cut.lastIndexOf(sep)
  return `${cut.slice(0, at > 0 ? at : max)}…`
}

/** What goes in <title>. */
export const documentTitle = (title: string | null | undefined, lang: Locale = locale) => (title ? `${title} · ${SITE_NAME}` : `${SITE_NAME} · ${TAGLINE[lang]}`)

/** Every lesson path that gets its own HTML copy. */
export const lessonPaths = () => LESSONS.map((l) => `/learn/lesson/${l.id}`)
