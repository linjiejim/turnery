import * as React from "react"
import { Link, useLocation, useNavigate } from "react-router"
import { Hammer } from "lucide-react"
import { MoreCourses } from "jim-learn/kit/shell"
import { cn } from "@/lib/utils"
import { Page, PageHeader, Section } from "@/components/ui/page"
import { KIND_ICON, KIND_LABEL } from "@/components/learn/kinds"
import { StartingPoints, StartRoute } from "@/components/learn-path"
import { chapterDone, codeHref, ELECTIVES, itemDone, ITEMS, MAIN_LINE, projectTitle, stageItems, TOC_COUNTS, type TocStage } from "@/content/toc"
import { projectSteps } from "@/content/practice"
import { useProgress } from "@/lib/progress"
import { t } from "@/lib/i18n"

/**
 * The learning section's landing page: where to start (five lessons, or by background), and the
 * whole course at a glance: the main line's four stages and the two electives,
 * each with its chapters. The contents on the left hold the same, item by item. Last, the
 * series' other courses.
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
        info={t(
          "课程大纲依据各厂商官方课程、认证考纲和 DFM 设计指南整理。要动手才学得会的做成 3D 互动课，读懂就够的做成图文卡，真实零件做成拆解。没有考试。",
          "The syllabus follows the vendors' official courses, certification exams and DFM design guides. What you have to try with your hands is a 3D lesson, what you only need to understand is a card, real parts are teardowns. There are no tests.",
        )}
      />
      <p className="-mt-2 max-w-[44em] text-reading text-muted-foreground">
        {t(
          `一条主线分四个阶段，从读图到做得出来；另有两个选修方向：曲面造型和产品设计。一共 ${TOC_COUNTS.lessons} 节 3D 互动课、${TOC_COUNTS.cards} 张图文卡和 ${TOC_COUNTS.teardowns} 个真实零件的拆解。`,
          `One main line in four stages, from reading a drawing to a part that can be made, and two electives: surfaces and styling, and product design. ${TOC_COUNTS.lessons} hands-on 3D lessons, ${TOC_COUNTS.cards} cards and ${TOC_COUNTS.teardowns} teardowns of real parts.`,
        )}
        {finished > 0 && <span className="ml-1 font-medium text-foreground">{t(`你已学完 ${finished} / ${ITEMS.length}。`, `You've finished ${finished} of ${ITEMS.length}.`)}</span>}
      </p>

      <section className="mt-10 rounded-xl border bg-sunken px-6 pt-6 pb-4 max-sm:px-4">
        <h2 className="text-title font-semibold">{t("从这里开始", "Start here")}</h2>
        <p className="mt-1 text-body text-muted-foreground">{t("五节课，一个小时左右。后面所有的课都建立在它们上面。", "Five lessons, about an hour. Everything after builds on them.")}</p>
        <StartRoute className="mt-6" />
      </section>

      <Section title={t("按你的背景挑起点", "Or start from your background")} className="mt-12">
        <StartingPoints />
      </Section>

      <div className="mt-14 flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <h2 className="text-title font-semibold">{t("主线", "The main line")}</h2>
        <Legend />
      </div>
      {MAIN_LINE.map((stage) => (
        <StageBlock key={stage.id} stage={stage} done={progress.done} />
      ))}
      <h2 className="mt-14 text-title font-semibold">{t("选修方向", "Electives")}</h2>
      <p className="mt-1 text-body text-muted-foreground">{t("学完主线前两个阶段就能选修，两个方向互不依赖。", "Open once the first two stages are done; the two don't depend on each other.")}</p>
      {ELECTIVES.map((stage) => (
        <StageBlock key={stage.id} stage={stage} done={progress.done} />
      ))}

      {/* The series' other courses, from jim-learn's registry: the same section their home pages end with. */}
      <MoreCourses className="mt-14" />
    </Page>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-small text-muted-foreground">
      {(["lesson", "card", "teardown"] as const).map((kind) => {
        const Icon = KIND_ICON[kind]
        return (
          <span key={kind} className="flex items-center gap-1.5">
            <Icon className={cn("size-3.5", kind === "lesson" && "text-primary")} />
            {KIND_LABEL[kind]}
          </span>
        )
      })}
      <span className="flex items-center gap-1.5">
        <Hammer className="size-3.5" />
        {t("综合项目", "Project")}
      </span>
    </div>
  )
}

/** One stage: its number, what it covers, and its chapters as tiles; then its projects. */
function StageBlock({ stage, done }: { stage: TocStage; done: string[] }) {
  const items = stageItems(stage)
  const finished = items.filter((i) => itemDone(i, done)).length
  return (
    <section id={stage.id} className="mt-8 scroll-mt-20 border-t pt-6">
      <div className="flex items-baseline gap-3 max-sm:flex-col max-sm:gap-1">
        {stage.n && <span aria-hidden className="text-title font-semibold tabular text-faint-foreground">{String(stage.n).padStart(2, "0")}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="text-title font-semibold">{stage.title}</h3>
          <p className="mt-0.5 text-body text-muted-foreground">{stage.summary}</p>
        </div>
        <span className="shrink-0 text-small tabular text-faint-foreground">{t(`${finished} / ${items.length} 已学`, `${finished} / ${items.length} done`)}</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {stage.chapters.map((c) => {
          const kinds = (["lesson", "teardown", "card"] as const).map((k) => [k, c.items.filter((i) => i.kind === k).length] as const).filter(([, n]) => n > 0)
          const empty = c.items.length === 0
          return (
            <Link key={c.id} to={c.to} className={cn("flex flex-col rounded-lg border p-3 transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40", empty && "border-dashed")}>
              <span className="flex items-center gap-2">
                <span className={cn("min-w-0 flex-1 text-body font-medium", empty && "text-muted-foreground")}>{c.title}</span>
                {!empty && (
                  <span className="shrink-0 text-caption tabular text-faint-foreground">
                    {chapterDone(c, done)}/{c.items.length}
                  </span>
                )}
              </span>
              <span className="mt-1 flex flex-wrap gap-x-3 text-small text-muted-foreground">
                {empty
                  ? t(`在写 · ${c.planned.length} 个话题`, `Being written · ${c.planned.length} topics`)
                  : kinds.map(([k, n]) => {
                      const Icon = KIND_ICON[k]
                      return (
                        <span key={k} className="flex items-center gap-1" title={KIND_LABEL[k]}>
                          <Icon className={cn("size-3.5", k === "lesson" && "text-primary")} aria-label={KIND_LABEL[k]} />
                          {n}
                        </span>
                      )
                    })}
                {!empty && c.planned.length > 0 && <span className="text-faint-foreground">{t(`另有 ${c.planned.length} 个在写`, `${c.planned.length} more coming`)}</span>}
              </span>
            </Link>
          )
        })}
      </div>
      {stage.projects.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-small">
          {stage.projects.map((p) => {
            const steps = projectSteps(p.id)
            return (
              <li key={p.id} id={p.id} className="flex scroll-mt-24 items-center gap-1.5">
                <Hammer className={cn("size-3.5", steps.length ? "text-primary" : "text-faint-foreground")} />
                {steps.length ? (
                  <Link to={`/studio?practice=${steps[0].id}`} className="font-medium underline-offset-4 hover:underline">
                    {projectTitle(p.title)}
                  </Link>
                ) : (
                  <span className="text-faint-foreground">
                    {projectTitle(p.title)}
                    {t("（在写）", " (coming)")}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

