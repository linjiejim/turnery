import * as React from "react"
import { Link } from "react-router"
import { ChevronRight, CircleCheck, Hammer } from "lucide-react"
import { KIND_ICON, KIND_LABEL } from "@/components/learn/kinds"
import { cn } from "@/lib/utils"
import { useTocPlace } from "@/components/learn/place"
import { chapterDone, ELECTIVES, itemDone, MAIN_LINE, projectTitle, stageItems, type StageId, type TocStage } from "@/content/toc"
import { projectSteps } from "@/content/practice"
import { practiceKey } from "@/studio/practice-state"
import { useProgress } from "@/lib/progress"
import { shortTitle } from "@/lib/learn-items"
import { t } from "@/lib/i18n"

/**
 * The learning section's contents (docs/specs/2026-11-30-learn-section.md), in the kit shell's sidebar
 * under its pages (learn-shell.tsx): the main line and the electives, stage → chapter → item. Stages fold
 * (remembered); the current page's stage is always open and its chapter lists its items, each with its
 * kind and a tick when done. Rows are links, so they open in a new tab and prefetch like any other link,
 * and the shell closes its phone drawer on every navigation. Same rows as the kit's NavItem (30 high,
 * pressed fill for the current one). The shell's sidebar folded to its icon rail has no room for them.
 */

const CONTENTS = t("目录", "Contents")

const OPEN_KEY = "turnery:toc-open"
function readOpen(): StageId[] {
  try {
    const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "null")
    return Array.isArray(v) ? v : ["space"]
  } catch {
    return ["space"]
  }
}

const row = (active?: boolean, muted?: boolean) =>
  cn(
    "flex h-(--nav-item-h) w-full min-w-0 items-center gap-2 rounded-md px-2 text-body text-muted-foreground outline-none",
    "transition-colors duration-(--duration-fast) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
    active && "bg-pressed font-medium text-foreground hover:bg-pressed",
    muted && !active && "text-faint-foreground",
  )

const Count = ({ n, of }: { n: number; of: number }) => (
  <span className="shrink-0 text-caption tabular text-faint-foreground">
    {n}/{of}
  </span>
)

/** The nearest box that scrolls: the shell's sidebar, or its drawer on a phone. */
function scroller(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p
  return null
}

export function LearnNav() {
  const { done } = useProgress()
  const place = useTocPlace()
  const [open, setOpen] = React.useState<StageId[]>(readOpen)
  const toggle = (id: StageId) =>
    setOpen((o) => {
      const next = o.includes(id) ? o.filter((x) => x !== id) : [...o, id]
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next))
      } catch {
        /* this visit only */
      }
      return next
    })

  // The current row in view: the sidebar scrolls on its own (centre it once per page).
  const ref = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    const box = scroller(ref.current)
    const el = ref.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!box || !el) return
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - box.clientHeight / 3
  }, [place.path])

  const stageBlock = (stage: TocStage) => {
    const items = stageItems(stage)
    const finished = items.filter((i) => itemDone(i, done)).length
    const current = place.stage?.id === stage.id
    const expanded = current || open.includes(stage.id)
    const listId = `toc-${stage.id}`
    return (
      <li key={stage.id}>
        <button type="button" aria-expanded={expanded} aria-controls={listId} onClick={() => !current && toggle(stage.id)} className={cn(row(), "text-foreground", current && "cursor-default hover:bg-transparent")}>
          <ChevronRight className={cn("text-faint-foreground transition-transform duration-(--duration-fast)", expanded && "rotate-90")} />
          {stage.n && <span className="w-3 shrink-0 text-center text-small font-medium tabular text-muted-foreground">{stage.n}</span>}
          <span className="min-w-0 flex-1 truncate text-left font-medium">{stage.title}</span>
          <Count n={finished} of={items.length} />
        </button>
        {expanded && (
          <ul id={listId} className="my-0.5 ml-4 flex flex-col gap-px border-l pl-1.5">
            {stage.chapters.map((c) => {
              const here = place.chapter?.id === c.id
              const empty = c.items.length === 0
              return (
                <li key={c.id}>
                  <Link to={c.to} aria-current={place.path === c.to ? "page" : undefined} title={c.title} className={row(place.path === c.to, empty)}>
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    {empty ? <span className="shrink-0 text-caption text-faint-foreground">{t("在写", "Soon")}</span> : <Count n={chapterDone(c, done)} of={c.items.length} />}
                  </Link>
                  {here && c.items.length > 0 && (
                    <ul className="my-0.5 ml-3 flex flex-col gap-px border-l pl-1.5">
                      {c.items.map((item) => {
                        const Icon = KIND_ICON[item.kind]
                        const finished = itemDone(item, done)
                        return (
                          <li key={item.to}>
                            <Link to={item.to} aria-current={place.path === item.to ? "page" : undefined} title={`${KIND_LABEL[item.kind]} · ${item.title}`} className={row(place.path === item.to)}>
                              <Icon aria-label={KIND_LABEL[item.kind]} className={item.kind === "lesson" ? "text-primary" : undefined} />
                              <span className="min-w-0 flex-1 truncate">{item.short}</span>
                              {finished && <CircleCheck className="text-success" aria-label={t("已完成", "Done")} />}
                            </Link>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </li>
              )
            })}
            {stage.projects.map((p) => (
              <ProjectRow key={p.id} id={p.id} title={shortTitle(projectTitle(p.title))} done={done} />
            ))}
          </ul>
        )}
      </li>
    )
  }

  return (
    <nav ref={ref} aria-label={CONTENTS} className="flex flex-col group-data-[sidebar=collapsed]/shell:hidden">
      <div className="mt-4 mb-1 px-2 font-sans text-caption font-medium text-faint-foreground">{t("主线", "Main line")}</div>
      <ul className="flex flex-col gap-px">{MAIN_LINE.map(stageBlock)}</ul>
      <div className="mt-4 mb-1 px-2 font-sans text-caption font-medium text-faint-foreground">{t("选修方向", "Electives")}</div>
      <ul className="flex flex-col gap-px">{ELECTIVES.map(stageBlock)}</ul>
    </nav>
  )
}

/** A workbench project at the end of its stage: opens at the first step not done; not listed until it has steps. */
function ProjectRow({ id, title, done }: { id: string; title: string; done: string[] }) {
  const steps = projectSteps(id)
  if (!steps.length) return null
  const finished = steps.filter((s) => done.includes(practiceKey(s.id))).length
  const next = steps.find((s) => !done.includes(practiceKey(s.id))) ?? steps[0]
  return (
    <li>
      <Link to={`/studio?practice=${next.id}`} title={`${t("综合项目", "Project")} · ${title}`} className={row()}>
        <Hammer aria-label={t("综合项目", "Project")} />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {finished === steps.length ? <CircleCheck className="text-success" aria-label={t("已完成", "Done")} /> : <Count n={finished} of={steps.length} />}
      </Link>
    </li>
  )
}
