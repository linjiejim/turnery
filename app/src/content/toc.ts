import modelIndex from "../../public/models/index.json"
import { PROJECTS, TEARDOWN_CODES, TRACKS, type Module, type Project } from "./curriculum"
import { LESSONS } from "./lessons"
import type { LessonMeta } from "./lessons/types"
import { CARDS } from "./cards"
import { EN } from "./en/ready"
import { chapterId, learnPath } from "@/lib/learn-paths"
import { shortTitle } from "@/lib/learn-items"
import type { ModelIndexEntry } from "@/three/model-index"
import { t } from "@/lib/i18n"

/**
 * The learning section's table of contents (docs/specs/2026-11-30-learn-section.md): one main line in
 * four stages and two electives, each stage a run of chapters (the curriculum's modules), each chapter
 * the lessons, teardowns and cards that open today, in outline order. The curriculum's codes and data
 * stay as they are; this is only how they are shown.
 */

export type TocKind = "lesson" | "card" | "teardown"

export type TocItem = {
  kind: TocKind
  /** Lesson id, card code or model id. */
  id: string
  to: string
  /** The outline code it is listed at: its anchor on the chapter page. */
  code: string
  title: string
  /** The title without its subtitle (「基准面：一切几何的参照」 → 「基准面」), for the sidebar. */
  short: string
  gist: string
  minutes?: number
  /** Done once every one of these is (progress keys: outline codes, model ids). */
  doneKeys: string[]
}

export type PlannedTopic = { code: string; title: string; goal: string }

export type TocChapter = {
  /** "1.2" for module M1.2. */
  id: string
  module: Module
  title: string
  to: string
  stage: string
  items: TocItem[]
  /** Outline entries nothing teaches yet. */
  planned: PlannedTopic[]
}

export type StageId = "space" | "parts" | "assembly" | "making" | "surfaces" | "product"

export type TocStage = {
  id: StageId
  /** 1–4 on the main line; electives have none. */
  n: number | null
  title: string
  summary: string
  chapters: TocChapter[]
  /** Projects that tie the stage together, shown at its end. */
  projects: Project[]
}

/** Which curriculum tracks make each stage, in order. */
const STAGE_DEFS: { id: StageId; n: number | null; tracks: string[]; projects: string[]; title: string; summary: string }[] = [
  {
    id: "space",
    n: 1,
    tracks: ["T0"],
    projects: [],
    title: t("空间与读图", "Space and drawings"),
    summary: t("坐标、视图和基准，看懂三视图和剖视，分清实体、曲面和网格。", "Coordinates, views and datums; reading orthographic and section views; solids, surfaces and meshes."),
  },
  {
    id: "parts",
    n: 2,
    tracks: ["T1"],
    projects: ["P5", "P6"],
    title: t("参数化零件", "Parametric parts"),
    summary: t("草图和约束、基础特征、特征树，做出改得动的零件。", "Sketches and constraints, the basic features and the feature tree: parts you can change."),
  },
  {
    id: "assembly",
    n: 3,
    tracks: ["T2", "T3"],
    projects: ["P4"],
    title: t("装配与图纸", "Assemblies and drawings"),
    summary: t("零件装起来、动起来，再画成别人看得懂的图纸，标上公差。", "Put parts together and make them move, then draw them so others can read them, with tolerances."),
  },
  {
    id: "making",
    n: 4,
    tracks: ["T4"],
    projects: ["P1", "P2", "P3"],
    title: t("为制造而设计", "Design for manufacturing"),
    summary: t("3D 打印、CNC、钣金和注塑各自的规矩，让零件做得出来。", "The rules of 3D printing, CNC, sheet metal and molding, so parts can be made."),
  },
  {
    id: "surfaces",
    n: null,
    tracks: ["T5"],
    projects: [],
    title: t("曲线曲面与造型", "Curves, surfaces and styling"),
    summary: t("NURBS 曲线、曲面构建和质量分析，Class-A 入门。", "NURBS curves, building and checking surfaces, an introduction to Class-A."),
  },
  {
    id: "product",
    n: null,
    tracks: ["T6"],
    projects: [],
    title: t("产品设计", "Product design"),
    summary: t("设计流程、造型、人机、CMF、表达和产品结构。", "Design process, form, ergonomics, CMF, presentation and product structure."),
  },
]

/**
 * Teardowns TEARDOWN_CODES doesn't place (it has one per code): where the contents list them, so all of
 * them are in the contents. Box B sits with box A (one box, two orders); the gear is driven by its
 * module and tooth count; the keycap is a loft; the toothbrush handle is about grip.
 */
const MORE_TEARDOWNS: Record<string, string[]> = {
  "1.3.4": ["box_shell_first"],
  "1.1.6": ["gear"],
  "1.2.8": ["keycap"],
  "6.2.2": ["toothbrush_handle"],
}

const rawModels = modelIndex as Record<string, ModelIndexEntry>
/** The baked models' titles, in the page's language. */
export const MODELS: Record<string, ModelIndexEntry> = EN ? EN.localizeIndex(rawModels) : rawModels

const lessonItem = (l: LessonMeta, code: string): TocItem => ({
  kind: "lesson",
  id: l.id,
  to: learnPath.lesson(l.id),
  code,
  title: l.title,
  short: shortTitle(l.title),
  gist: l.gist,
  minutes: l.minutes,
  doneKeys: l.codes,
})

function teardownItem(id: string, code: string): TocItem | null {
  const m = MODELS[id]
  if (!m) return null
  return { kind: "teardown", id, to: learnPath.teardown(id), code, title: m.title, short: shortTitle(m.title), gist: m.subtitle, doneKeys: [id] }
}

function buildChapter(mod: Module, stage: StageId, seen: Set<string>): TocChapter {
  const items: TocItem[] = []
  const planned: PlannedTopic[] = []
  const add = (item: TocItem | null) => {
    if (!item || seen.has(item.to)) return
    seen.add(item.to)
    items.push(item)
  }
  for (const entry of mod.lessons) {
    const code = entry.id
    // What opens at this code, in the old order of preference: lessons, then teardowns, then the card.
    const lessons = LESSONS.filter((l) => l.codes.includes(code))
    const teardowns = [TEARDOWN_CODES[code], ...(MORE_TEARDOWNS[code] ?? [])].filter((x): x is string => !!x)
    const card = CARDS.some((c) => c.code === code)
    for (const l of lessons) add(lessonItem(l, code))
    for (const id of teardowns) add(teardownItem(id, code))
    if (card) add({ kind: "card", id: code, to: learnPath.card(code), code, title: entry.title, short: shortTitle(entry.title), gist: entry.goal, doneKeys: [code] })
    const taught = lessons.length > 0 || card || teardowns.some((id) => MODELS[id])
    if (!taught) planned.push({ code, title: entry.title, goal: entry.goal })
  }
  const id = chapterId(mod.id)
  return { id, module: mod, title: mod.title, to: learnPath.chapter(id), stage, items, planned }
}

export const STAGES: TocStage[] = (() => {
  const seen = new Set<string>()
  return STAGE_DEFS.map((d) => ({
    id: d.id,
    n: d.n,
    title: d.title,
    summary: d.summary,
    chapters: TRACKS.filter((tr) => d.tracks.includes(tr.id)).flatMap((tr) => tr.modules.map((m) => buildChapter(m, d.id, seen))),
    projects: d.projects.flatMap((id) => PROJECTS.find((p) => p.id === id) ?? []),
  }))
})()

export const MAIN_LINE = STAGES.filter((s) => s.n !== null)
export const ELECTIVES = STAGES.filter((s) => s.n === null)

export const CHAPTERS: TocChapter[] = STAGES.flatMap((s) => s.chapters)
/** Every item, in contents order: the main line, then the electives. */
export const ITEMS: TocItem[] = CHAPTERS.flatMap((c) => c.items)

export const findChapter = (id: string | undefined) => CHAPTERS.find((c) => c.id === id)
export const stageOf = (chapter: TocChapter) => STAGES.find((s) => s.id === chapter.stage)!
export const itemAt = (to: string) => ITEMS.find((i) => i.to === to)
export const chapterOfItem = (to: string) => CHAPTERS.find((c) => c.items.some((i) => i.to === to))
/** The chapter an outline code belongs to (whether or not anything teaches it yet). */
export const chapterOfCode = (code: string) => CHAPTERS.find((c) => c.module.lessons.some((l) => l.id === code))
/** Where an outline code is shown: its chapter, at its anchor. */
export const codeHref = (code: string) => {
  const c = chapterOfCode(code)
  return c ? `${c.to}#${code}` : learnPath.home
}

export const itemDone = (item: TocItem, done: string[]) => item.doneKeys.length > 0 && item.doneKeys.every((k) => done.includes(k))
export const chapterDone = (chapter: TocChapter, done: string[]) => chapter.items.filter((i) => itemDone(i, done)).length
export const stageItems = (stage: TocStage) => stage.chapters.flatMap((c) => c.items)

/** The items before and after one, in contents order (across chapters and stages). */
export function neighbours(to: string): { prev?: TocItem; next?: TocItem } {
  const i = ITEMS.findIndex((x) => x.to === to)
  if (i < 0) return {}
  return { prev: ITEMS[i - 1], next: ITEMS[i + 1] }
}

/** The chapters either side of one. */
export function chapterNeighbours(id: string): { prev?: TocChapter; next?: TocChapter } {
  const i = CHAPTERS.findIndex((c) => c.id === id)
  return i < 0 ? {} : { prev: CHAPTERS[i - 1], next: CHAPTERS[i + 1] }
}

/** How many of each kind the contents hold. */
export const TOC_COUNTS = {
  lessons: ITEMS.filter((i) => i.kind === "lesson").length,
  cards: ITEMS.filter((i) => i.kind === "card").length,
  teardowns: ITEMS.filter((i) => i.kind === "teardown").length,
}

/** 「阶段 2 · 参数化零件」, 「选修 · 产品设计」: a stage as breadcrumbs name it. */
export const stageLabel = (stage: TocStage) => (stage.n ? t(`阶段 ${stage.n} · ${stage.title}`, `Stage ${stage.n} · ${stage.title}`) : t(`选修 · ${stage.title}`, `Elective · ${stage.title}`))

/** 「手持小家电外壳：…（ID 与工程结合）」 → without the trailing remark in brackets. */
export const projectTitle = (title: string) => title.replace(/[（(][^）)]*[）)]$/, "")
