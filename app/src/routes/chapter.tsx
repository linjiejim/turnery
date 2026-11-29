import * as React from "react"
import { Link, useLocation, useParams } from "react-router"
import { ArrowLeft, ArrowRight, Check, ChevronRight, Hammer } from "lucide-react"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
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
 * One chapter (a curriculum module): what opens today in outline order, each with its kind, length
 * and whether it's done; then what is still being written, folded and faint, so the outline is whole
 * without links that lead nowhere. Old links to an outline code (/learn#1.2.5) land here, at it.
 */
export function ChapterPage() {
  const { chapter: id } = useParams()
  const chapter = findChapter(id)
  const { done } = useProgress()
  const { hash } = useLocation()
  // A link to one outline code: open the planned list if it is there, then bring it into view.
  React.useEffect(() => {
    if (!hash) return
    const el = document.getElementById(decodeURIComponent(hash.slice(1)))
    el?.closest("details")?.setAttribute("open", "")
    el?.scrollIntoView({ block: "center" })
  }, [hash, id])

  if (!chapter)
    return (
      <Page width="narrow" className="mx-auto">
        <StateView
          kind="empty"
          title={t("没有这一章", "No such chapter")}
          action={
            <Button asChild>
              <Link to={learnPath.home}>{t("回到学习首页", "Back to Learn")}</Link>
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
    <Page width="narrow" className="mx-auto pb-16">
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
          chapter.items.length > 0 && (
            <span className="text-small tabular text-muted-foreground">{t(`已学 ${finished} / ${chapter.items.length}`, `${finished} of ${chapter.items.length} done`)}</span>
          )
        }
      />

      {chapter.items.length > 0 ? (
        <ol className="overflow-hidden rounded-lg border">
          {chapter.items.map((item, i) => (
            <ItemRow key={item.to} item={item} done={itemDone(item, done)} anchor={chapter.items.findIndex((x) => x.code === item.code) === i} />
          ))}
        </ol>
      ) : (
        <div className="rounded-lg border bg-sunken px-5 py-6">
          <div className="text-heading font-semibold">{t("这一章还在写", "This chapter is still being written")}</div>
          <p className="mt-1 text-body text-muted-foreground">
            {t("下面是它要讲的话题。先接着学下一章，写好了会出现在目录里。", "Here is what it will cover. Carry on with the next chapter; these will show up in the contents once written.")}
          </p>
        </div>
      )}

      {chapter.planned.length > 0 && <Planned chapter={chapter} open={chapter.items.length === 0} />}
      {last && <StageProjects stage={stage} done={done} />}

      <div className="mt-10 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        {prev ? <ChapterLink chapter={prev} dir="prev" /> : <span className="max-sm:hidden" />}
        {next && <ChapterLink chapter={next} dir="next" primary={chapter.items.length === 0} />}
      </div>
    </Page>
  )
}

function ItemRow({ item, done, anchor }: { item: TocItem; done: boolean; anchor: boolean }) {
  const Icon = KIND_ICON[item.kind]
  return (
    <li id={anchor ? item.code : undefined} className="scroll-mt-28 border-b last:border-b-0 target:bg-selected">
      <Link to={item.to} className="flex items-center gap-3 px-4 py-3 transition-colors duration-(--duration-fast) hover:bg-accent">
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full text-caption font-medium tabular [&_svg]:size-4",
            done ? "bg-success-subtle text-success" : item.kind === "lesson" ? "bg-selected text-primary" : "bg-muted text-muted-foreground",
          )}
        >
          {done ? <Check aria-label={t("已完成", "Done")} /> : <Icon aria-label={KIND_LABEL[item.kind]} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-body font-medium">{item.title}</span>
            <span className="text-caption text-faint-foreground">
              {KIND_LABEL[item.kind]}
              {item.minutes ? t(` · ${item.minutes} 分钟`, ` · ${item.minutes} min`) : item.kind === "card" ? t(" · 3–5 分钟", " · 3–5 min") : ""}
            </span>
          </span>
          <span className="mt-0.5 line-clamp-2 block text-small text-muted-foreground">{item.gist}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint-foreground" />
      </Link>
    </li>
  )
}

/** The topics nothing teaches yet: their titles and goals, faint, folded unless the chapter has nothing else. */
function Planned({ chapter, open }: { chapter: TocChapter; open: boolean }) {
  const n = chapter.planned.length
  return (
    <details className="group mt-4" open={open || undefined}>
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-small text-muted-foreground select-none hover:text-foreground">
        <ChevronRight className="size-3.5 transition-transform duration-(--duration-fast) group-open:rotate-90" />
        {open ? t(`要讲的 ${n} 个话题`, n === 1 ? "1 topic to come" : `${n} topics to come`) : t(`还有 ${n} 个话题在写`, n === 1 ? "1 more topic being written" : `${n} more topics being written`)}
      </summary>
      <ul className="mt-2 flex flex-col gap-2 pl-5">
        {chapter.planned.map((p) => (
          <li key={p.code} id={p.code} className="scroll-mt-28 rounded-md px-2 py-1 text-faint-foreground target:bg-selected target:text-muted-foreground">
            <div className="text-body">{p.title}</div>
            <div className="text-small">{p.goal}</div>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** A stage's workbench projects, under its last chapter: the open ones link into the workbench. */
export function StageProjects({ stage, done, className }: { stage: TocStage; done: string[]; className?: string }) {
  if (!stage.projects.length) return null
  return (
    <section className={cn("mt-8", className)}>
      <h2 className="text-heading font-semibold">{t("综合项目", "Projects")}</h2>
      <p className="mt-1 text-small text-muted-foreground">{t("把这一阶段的课串起来，在工作台里一步步做完一件东西，每一步由内核核对。", "Tie the stage together: build one thing step by step in the workbench, every step checked by the kernel.")}</p>
      <ul className="mt-3 flex flex-col gap-2">
        {stage.projects.map((p) => {
          const steps = projectSteps(p.id)
          const title = projectTitle(p.title)
          if (!steps.length)
            return (
              <li key={p.id} id={p.id} className="flex items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-faint-foreground">
                <Hammer className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 text-body">{title}</span>
                <Badge tone="outline">{t("规划中", "Planned")}</Badge>
              </li>
            )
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
                    {t(`工作台项目 · ${steps.length} 步`, `Workbench project · ${steps.length} steps`)}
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

function ChapterLink({ chapter, dir, primary }: { chapter: TocChapter; dir: "prev" | "next"; primary?: boolean }) {
  return (
    <Link
      to={chapter.to}
      className={cn(
        "flex flex-col gap-0.5 rounded-lg border p-3 transition-colors duration-(--duration-fast) hover:bg-accent",
        dir === "next" && "col-start-2 items-end text-right max-sm:col-start-1 max-sm:items-start max-sm:text-left",
        primary && "border-primary",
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
