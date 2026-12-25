import * as React from "react"
import { Link, useLocation, useParams } from "react-router"
import { ArrowLeft, ArrowRight, Box, Check, ChevronRight, Hammer } from "lucide-react"
import { LessonCard, LessonCards, useChapterArt } from "jim-learn/kit/shell"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Page, PageHeader } from "@/components/ui/page"
import { StateView } from "@/components/ui/state"
import { KIND_ICON, KIND_LABEL } from "@/components/learn/kinds"
import { chapterDone, chapterNeighbours, findChapter, itemDone, projectTitle, stageLabel, stageOf, type TocChapter, type TocItem, type TocStage } from "@/content/toc"
import { projectSteps } from "@/content/practice"
import { practiceKey } from "@/studio/practice-state"
import { useProgress } from "@/lib/progress"
import { learnPath } from "@/lib/learn-paths"
import { t } from "@/lib/i18n"

/**
 * One chapter (a curriculum module): what opens today in outline order, a card each with a drawing of its
 * idea (content/art/), its kind, length and whether it's done. An outline entry nothing teaches yet isn't shown: a reader has no use
 * for it. Old links to an outline code (/learn#1.2.5) land here, at it.
 */
export function ChapterPage() {
  const { chapter: id } = useParams()
  const chapter = findChapter(id)
  const { done } = useProgress()
  const { hash } = useLocation()
  const art = useChapterArt(id ?? "", Box)
  // A link to one outline code: bring its card into view.
  React.useEffect(() => {
    if (!hash) return
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: "center" })
  }, [hash, id])

  if (!chapter?.items.length)
    return (
      <Page width="narrow">
        <StateView
          kind="empty"
          title={t("没有这一章", "No such chapter")}
          action={
            <Button asChild>
              <Link to={learnPath.home}>{t("回到学习", "Back to Learn")}</Link>
            </Button>
          }
        />
      </Page>
    )

  const stage = stageOf(chapter)
  const { prev, next } = chapterNeighbours(chapter.id)
  const finished = chapterDone(chapter, done)
  const last = stage.chapters[stage.chapters.length - 1] === chapter
  return (
    <Page width="narrow" className="pb-16">
      <nav aria-label={t("所在位置", "Breadcrumb")} className="mb-3 flex flex-wrap items-center gap-x-1.5 text-small text-muted-foreground">
        <Link to={learnPath.home} className="hover:text-foreground">
          {t("学习", "Learn")}
        </Link>
        <span className="text-faint-foreground">/</span>
        <Link to={`${learnPath.home}#${stage.id}`} className="hover:text-foreground">
          {stageLabel(stage)}
        </Link>
      </nav>
      <PageHeader
        title={chapter.title}
        actions={
          <span className="text-small tabular text-muted-foreground">{t(`已学 ${finished} / ${chapter.items.length}`, `${finished} of ${chapter.items.length} done`)}</span>
        }
      />

      <LessonCards>
        {chapter.items.map((item, i) => (
          <ItemCard key={item.to} item={item} art={art(item.id)} done={itemDone(item, done)} anchor={chapter.items.findIndex((x) => x.code === item.code) === i} />
        ))}
      </LessonCards>

      {last && <StageProjects stage={stage} done={done} />}

      <div className="mt-10 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        {prev ? <ChapterLink chapter={prev} dir="prev" /> : <span className="max-sm:hidden" />}
        {next && <ChapterLink chapter={next} dir="next" />}
      </div>
    </Page>
  )
}

/** One item's card. An old link to its outline code (/learn/1.2#1.2.5) lands on it. */
function ItemCard({ item, art, done, anchor }: { item: TocItem; art: React.ReactNode; done: boolean; anchor: boolean }) {
  const Icon = KIND_ICON[item.kind]
  return (
    <LessonCard
      id={anchor ? item.code : undefined}
      className="scroll-mt-28 [&:target>a]:bg-selected"
      to={item.to}
      mark={<Icon aria-hidden />}
      title={item.title}
      summary={item.gist}
      done={done}
      art={art}
      meta={
        <span>
          {KIND_LABEL[item.kind]}
          {item.minutes ? t(` · ${item.minutes} 分钟`, ` · ${item.minutes} min`) : item.kind === "card" ? t(" · 3–5 分钟", " · 3–5 min") : ""}
        </span>
      }
    />
  )
}

/** A stage's workbench projects, under its last chapter: the ones that have steps, each linked into the workbench. */
export function StageProjects({ stage, done, className }: { stage: TocStage; done: string[]; className?: string }) {
  const open = stage.projects.filter((p) => projectSteps(p.id).length)
  if (!open.length) return null
  return (
    <section className={cn("mt-8", className)}>
      <h2 className="text-heading font-semibold">{t("综合项目", "Projects")}</h2>
      <p className="mt-1 text-small text-muted-foreground">{t("在工作台里一步步做完一件东西，每步自动检查。", "Build one thing step by step in the Workbench, every step checked.")}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {open.map((p) => {
          const steps = projectSteps(p.id)
          const title = projectTitle(p.title)
          const finished = steps.filter((s) => done.includes(practiceKey(s.id))).length
          const nextStep = steps.find((s) => !done.includes(practiceKey(s.id))) ?? steps[0]
          return (
            <li key={p.id} id={p.id}>
              <Link to={`/studio?practice=${nextStep.id}`} className="flex items-center gap-3 rounded-lg border px-4 py-3 transition-colors duration-(--duration-fast) hover:bg-accent">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-selected text-primary [&_svg]:size-4">
                  <Hammer />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium">{title}</span>
                  <span className="block text-small text-muted-foreground">
                    {t(`${steps.length} 步`, `${steps.length} steps`)}
                    {finished > 0 && finished < steps.length && t(` · 做到第 ${finished} 步`, ` · ${finished} done`)}
                    {p.id === "P3" && t(" · 学过「产品结构」（选修）更好", " · easier after Product structure (elective)")}
                  </span>
                </span>
                {finished === steps.length ? <Check className="size-4 shrink-0 text-success" aria-label={t("已完成", "Done")} /> : <ChevronRight className="size-4 shrink-0 text-faint-foreground" />}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ChapterLink({ chapter, dir }: { chapter: TocChapter; dir: "prev" | "next" }) {
  return (
    <Link
      to={chapter.to}
      className={cn(
        "flex flex-col gap-0.5 rounded-lg border p-3 transition-colors duration-(--duration-fast) hover:bg-accent",
        dir === "next" && "col-start-2 items-end text-right max-sm:col-start-1 max-sm:items-start max-sm:text-left",
      )}
    >
      <span className="flex items-center gap-1 text-small text-muted-foreground">
        {dir === "prev" && <ArrowLeft className="size-3.5" />}
        {dir === "prev" ? t("上一章", "Previous chapter") : t("下一章", "Next chapter")}
        {dir === "next" && <ArrowRight className="size-3.5" />}
      </span>
      <span className="text-body font-medium">{chapter.title}</span>
    </Link>
  )
}
