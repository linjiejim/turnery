import * as React from "react"
import { Link, useLocation, useNavigate } from "react-router"
import { Box, Hammer } from "lucide-react"
import { ChapterCard, ChapterGrid, MoreCourses, useCoverArt } from "jim-learn/kit/shell"
import { Page, PageHeader, Section } from "@/components/ui/page"
import { StartingPoints, StartRoute } from "@/components/learn-path"
import { CHAPTER_CARDS } from "@/content/chapter-cards"
import { chapterDone, codeHref, ELECTIVES, itemDone, ITEMS, MAIN_LINE, openChapters, projectTitle, stageLabel, type TocChapter, type TocStage } from "@/content/toc"
import { projectSteps } from "@/content/practice"
import { useProgress } from "@/lib/progress"
import { startRouteMinutes } from "@/lib/learn-items"
import { t } from "@/lib/i18n"

/**
 * The learning section's landing page: five lessons to start with, then the whole course at a glance, a card per
 * chapter with its drawing and one sentence (content/chapter-cards.ts), the main line first and the two electives
 * after it. The contents on the left hold the same, item by item. Then starting points by background, the
 * projects and the series' other courses.
 */
export function LearnPage() {
  const progress = useProgress()
  const navigate = useNavigate()
  const { hash } = useLocation()
  // Old links to one outline code (/learn#1.2.5, from before the chapters) go on to its chapter;
  // a stage or a project (#parts, #P3) is on this page.
  React.useEffect(() => {
    const id = decodeURIComponent(hash.slice(1))
    if (!id) return
    if (/^\d+\.\d+\.\d+$/.test(id)) return void navigate(codeHref(id), { replace: true })
    document.getElementById(id)?.scrollIntoView({ block: "start" })
  }, [hash, navigate])

  const finished = ITEMS.filter((i) => itemDone(i, progress.done)).length
  return (
    <Page width="wide">
      <PageHeader
        title={t("学习", "Learn")}
        info={t("大纲参考各软件厂商的官方课程和认证考纲。", "The syllabus follows the vendors' official courses and certification exams.")}
        actions={finished > 0 && <span className="text-small tabular text-muted-foreground">{t(`已学 ${finished} / ${ITEMS.length}`, `${finished} of ${ITEMS.length} done`)}</span>}
      />

      <section className="rounded-xl border bg-sunken px-6 pt-6 pb-4 max-sm:px-4">
        <h2 className="text-title font-semibold">{t("从这五节开始", "Start with these five")}</h2>
        <p className="mt-1 text-body text-muted-foreground">{t(`约 ${startRouteMinutes()} 分钟`, `About ${startRouteMinutes()} min`)}</p>
        <StartRoute className="mt-6" />
      </section>

      <h2 className="mt-14 text-title font-semibold">{t("主线", "The main line")}</h2>
      <Chapters stages={MAIN_LINE} done={progress.done} />
      <h2 className="mt-14 text-title font-semibold">{t("选修方向", "Electives")}</h2>
      <p className="mt-1 text-body text-muted-foreground">{t("学完主线前两个阶段就能选修，两个方向互不依赖。", "Open once the first two stages are done; the two don't depend on each other.")}</p>
      <Chapters stages={ELECTIVES} done={progress.done} />
      <h2 className="mt-14 text-title font-semibold">{t("按你的背景挑起点", "Pick a starting point")}</h2>
      <StartingPoints className="mt-4" />
      <Projects />

      {/* The series' other courses, from jim-learn's registry: the same section their home pages end with. */}
      <MoreCourses className="mt-14" />
    </Page>
  )
}

/** Every chapter of these stages as a card, the stages running on in one grid; a link to a stage lands on its first. */
function Chapters({ stages, done }: { stages: TocStage[]; done: string[] }) {
  return (
    <ChapterGrid className="mt-5">
      {stages.flatMap((stage) => openChapters(stage).map((c, i) => <OneChapter key={c.id} chapter={c} kicker={stageLabel(stage)} anchor={i === 0 ? stage.id : undefined} done={done} />))}
    </ChapterGrid>
  )
}

function OneChapter({ chapter, kicker, anchor, done }: { chapter: TocChapter; kicker: string; anchor?: string; done: string[] }) {
  const card = CHAPTER_CARDS[chapter.id]
  const [ref, art] = useCoverArt<HTMLLIElement>(chapter.id, Box, card?.cover ?? chapter.items[0]?.id ?? "")
  return (
    <ChapterCard
      ref={ref}
      id={anchor}
      to={chapter.to}
      title={chapter.title}
      line={card?.line ?? ""}
      kicker={kicker}
      terms={card?.terms}
      art={art}
      done={chapterDone(chapter, done)}
      total={chapter.items.length}
    />
  )
}

/** The projects that tie a stage together, by name: the ones that open. The rest stay in the outline's data, unshown. */
function Projects() {
  const all = [...MAIN_LINE, ...ELECTIVES].flatMap((s) => s.projects).flatMap((p) => projectSteps(p.id).slice(0, 1).map((step) => ({ id: p.id, title: projectTitle(p.title), step: step.id })))
  if (!all.length) return null
  return (
    <Section title={t("综合项目", "Projects")} className="mt-14">
      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-body">
        {all.map((p) => (
          <li key={p.id} id={p.id} className="flex scroll-mt-24 items-center gap-1.5">
            <Hammer className="size-4 text-primary" />
            <Link to={`/studio?practice=${p.step}`} className="font-medium underline-offset-4 hover:underline">
              {p.title}
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}
